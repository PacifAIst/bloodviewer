// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

use bv_crypto::{
    Entropy, Error, Invitation, LinkError, LinkSecret, Reply, Role, Session, Stream, Timers,
};
use zeroize::{Zeroize as _, Zeroizing};

use crate::letter::Letter;
use crate::talk::{Checked, Order, Refusal, Report};

/// The first byte of a message in the session's own channel.
const ROUND: u8 = 0;
const SAID: u8 = 1;
const CONTROL: u8 = 2;

/// The link, the keys of one session, and what happens with them.
#[derive(Debug, Default)]
pub struct Cipher {
    link: Option<(Invitation, Role)>,
    call: Option<Call>,
}

#[derive(Debug)]
struct Call {
    role: Role,
    session: Session,
    /// Person: the helper's first key message. It waits until this side knows its own connection
    /// details, because both sides mix them into the key.
    waiting: Option<Vec<u8>>,
    /// The number of the key that the page knows about.
    reported: u32,
    /// Person: whether the screen is hidden for a while.
    hidden: bool,
    /// How many bytes of a picture have to stay readable: of key frames, and of all others.
    clear: (u8, u8),
}

impl Cipher {
    /// Does what the page asks for. `now` is in milliseconds and only goes up.
    pub fn handle(&mut self, now: u64, order: Order, rng: &mut dyn Entropy) -> Vec<Report> {
        match order {
            Order::Invite => vec![self.keep(LinkSecret::generate(rng), Role::Helper)],
            Order::Open { helper, fragment } => {
                let fragment = Zeroizing::new(fragment);
                let role = if helper { Role::Helper } else { Role::Person };
                let report = match LinkSecret::from_fragment(&fragment) {
                    Ok(secret) => self.keep(secret, role),
                    Err(error) => {
                        *self = Self::default();
                        let newer = matches!(error, LinkError::Newer);
                        Report::BadLink { newer }
                    }
                };
                vec![report]
            }
            Order::Begin => self.begin(),
            Order::End => {
                *self = Self::default();
                Vec::new()
            }
            Order::Typed(typed) => self.check(&typed),
            order => self.with_call(rng, |call, rng| call.handle(now, order, rng)),
        }
    }

    fn keep(&mut self, secret: LinkSecret, role: Role) -> Report {
        let report = Report::Link {
            helper: role == Role::Helper,
            fragment: secret.to_fragment(),
            room: secret.room_id(),
        };
        self.call = None;
        self.link = Some((Invitation::new(secret, role), role));
        report
    }

    fn begin(&mut self) -> Vec<Report> {
        let Some((invitation, role)) = &mut self.link else {
            return Vec::new();
        };
        let Ok(session) = invitation.session(Timers::default()) else {
            return self.refuse(Refusal::Link);
        };
        self.call = Some(Call {
            role: *role,
            session,
            waiting: None,
            reported: 0,
            hidden: false,
            clear: (0, 0),
        });
        Vec::new()
    }

    fn check(&mut self, typed: &str) -> Vec<Report> {
        let Some(call) = &mut self.call else {
            return Vec::new();
        };
        let checked = match call.session.confirm(typed) {
            Ok(true) => Checked::Right,
            Ok(false) => Checked::Wrong,
            Err(Error::Malformed) => Checked::NotSix,
            Err(Error::Untrusted) => return self.refuse(Refusal::Code),
            // Too early, or a second time.
            Err(_) => return Vec::new(),
        };
        vec![Report::Checked(checked)]
    }

    /// Forgets everything. Nothing can go on with this link.
    fn refuse(&mut self, why: Refusal) -> Vec<Report> {
        *self = Self::default();
        vec![Report::Refused(why)]
    }

    /// Call this about once a second.
    pub fn tick(&mut self, now: u64, rng: &mut dyn Entropy) -> Vec<Report> {
        self.with_call(rng, |call, rng| {
            let round = call.session.tick(now, rng)?;
            Ok(round
                .map(|round| to_channel(ROUND, round))
                .into_iter()
                .collect())
        })
    }

    /// Encrypts a frame in place. If this returns false, the frame must not leave the browser.
    #[must_use]
    pub fn seal(&mut self, now: u64, stream: Stream, key_frame: bool, frame: &mut Vec<u8>) -> bool {
        self.call.as_mut().is_some_and(|call| {
            if call.hidden && stream == Stream::Screen {
                return false;
            }
            let clear = match stream {
                Stream::Screen if key_frame => call.clear.0,
                Stream::Screen => call.clear.1,
                _ => 0,
            };
            call.session.seal(now, stream, clear, frame).is_ok()
        })
    }

    /// Decrypts a frame in place. If this returns false, the frame must be dropped. The first frame
    /// with a new key can complete a key round, so there may be something to report too.
    #[must_use]
    pub fn open(
        &mut self,
        now: u64,
        stream: Stream,
        frame: &mut Vec<u8>,
        rng: &mut dyn Entropy,
    ) -> (bool, Vec<Report>) {
        let Some(call) = &mut self.call else {
            return (false, Vec::new());
        };
        let good = call.session.open(now, stream, frame).is_ok();
        (good, call.news(rng))
    }

    fn with_call(
        &mut self,
        rng: &mut dyn Entropy,
        work: impl FnOnce(&mut Call, &mut dyn Entropy) -> Result<Vec<Report>, Error>,
    ) -> Vec<Report> {
        let Some(call) = &mut self.call else {
            return Vec::new();
        };
        match work(call, rng) {
            Ok(mut reports) => {
                reports.extend(call.news(rng));
                reports
            }
            Err(Error::Untrusted) => self.refuse(Refusal::Keys),
            // Something damaged, late or repeated. The room could send such things on purpose, so
            // they must not end a session.
            Err(_) => Vec::new(),
        }
    }
}

impl Call {
    fn handle(
        &mut self,
        now: u64,
        order: Order,
        rng: &mut dyn Entropy,
    ) -> Result<Vec<Report>, Error> {
        match order {
            Order::Details { number, text } => {
                let round = self.first_round(now, &text, rng)?;
                self.post(
                    &Letter::Details {
                        number,
                        text,
                        round,
                    },
                    rng,
                )
            }
            Order::Address(text) => self.post(&Letter::Address(text), rng),
            Order::Reroute => self.post(&Letter::Reroute, rng),
            Order::FromRoom(sealed) => {
                let letter = self.session.open_signal(now, &sealed)?;
                self.read(now, Letter::unpack(&letter).ok_or(Error::Malformed)?, rng)
            }
            Order::FromChannel(message) => match message.split_first() {
                Some((&ROUND, round)) => {
                    let reply = self.session.receive(now, round, rng)?;
                    Ok(reply
                        .send
                        .map(|round| to_channel(ROUND, round))
                        .into_iter()
                        .collect())
                }
                Some((&SAID, sealed)) => {
                    let mut said = sealed.to_vec();
                    self.session.open(now, Stream::Data, &mut said)?;
                    Ok(vec![Report::Said(said)])
                }
                Some((&CONTROL, sealed)) => {
                    let mut wish = sealed.to_vec();
                    self.session.open(now, Stream::Control, &mut wish)?;
                    // Whoever hides the screen doesn't want anybody to click in the dark either.
                    if self.hidden {
                        wish.zeroize();
                        return Ok(Vec::new());
                    }
                    Ok(vec![Report::Control(wish)])
                }
                _ => Err(Error::Malformed),
            },
            Order::Say(mut said) => {
                self.session.seal(now, Stream::Data, 0, &mut said)?;
                Ok(vec![to_channel(SAID, said)])
            }
            Order::Control(mut wish) => {
                self.session.seal(now, Stream::Control, 0, &mut wish)?;
                Ok(vec![to_channel(CONTROL, wish)])
            }
            Order::Hide(hide) => {
                self.hidden = hide;
                Ok(Vec::new())
            }
            Order::Invite | Order::Open { .. } | Order::Begin | Order::Typed(_) | Order::End => {
                Ok(Vec::new())
            }
        }
    }

    /// This side's connection details are known. Returns the key message that goes with them.
    fn first_round(
        &mut self,
        now: u64,
        details: &str,
        rng: &mut dyn Entropy,
    ) -> Result<Vec<u8>, Error> {
        if self.session.epoch() > 0 {
            return Ok(Vec::new());
        }
        self.session.bind(details.as_bytes())?;
        match self.role {
            Role::Helper => self.session.start(rng),
            Role::Person => {
                self.clear = readable_bytes(details);
                let offer = self.waiting.take().ok_or(Error::OutOfOrder)?;
                let answer = self.session.receive(now, &offer, rng)?;
                answer.send.ok_or(Error::OutOfOrder)
            }
        }
    }

    /// Reads a letter from the other browser.
    fn read(
        &mut self,
        now: u64,
        letter: Letter,
        rng: &mut dyn Entropy,
    ) -> Result<Vec<Report>, Error> {
        match letter {
            Letter::Details {
                number,
                text,
                round,
            } => {
                let mut replies = Vec::new();
                if self.session.epoch() == 0 {
                    self.session.bind(text.as_bytes())?;
                    if self.role == Role::Helper {
                        let reply = self.session.receive(now, &round, rng)?;
                        replies = self.reply(reply, rng)?;
                    } else {
                        self.waiting = Some(round);
                    }
                }
                // The page comes first, so that the connection can start as early as possible.
                replies.insert(0, Report::Details { number, text });
                Ok(replies)
            }
            Letter::Address(text) => Ok(vec![Report::Address(text)]),
            Letter::Round(round) => {
                let reply = self.session.receive(now, &round, rng)?;
                self.reply(reply, rng)
            }
            Letter::Reroute => Ok(vec![Report::Reroute]),
            Letter::Settled => Ok(Vec::new()),
        }
    }

    /// The first round goes through the room, because there is no connection yet.
    fn reply(&mut self, reply: Reply, rng: &mut dyn Entropy) -> Result<Vec<Report>, Error> {
        reply.send.map_or(Ok(Vec::new()), |round| {
            self.post(&Letter::Round(round), rng)
        })
    }

    fn post(&mut self, letter: &Letter, rng: &mut dyn Entropy) -> Result<Vec<Report>, Error> {
        Ok(vec![Report::ToRoom(
            self.session.seal_signal(&letter.pack(), rng)?,
        )])
    }

    /// Tells the page about a new key.
    fn news(&mut self, rng: &mut dyn Entropy) -> Vec<Report> {
        let number = self.session.epoch();
        if number == self.reported {
            return Vec::new();
        }
        self.reported = number;
        let code = self.session.code().unwrap_or_default();
        let mut reports = vec![Report::NewKey { number, code }];
        if (number, self.role) == (1, Role::Helper) {
            // This is the helper's first letter with the keys of the session. When the person's side
            // reads it, it stops accepting anything that is only sealed with the link.
            reports.extend(self.post(&Letter::Settled, rng).unwrap_or_default());
        }
        reports
    }
}

fn to_channel(kind: u8, message: Vec<u8>) -> Report {
    let mut out = vec![kind];
    out.extend(message);
    Report::ToChannel(out)
}

/// Browsers read the first bytes of a VP8 frame to cut it into packets, so these can't be
/// encrypted. They tell the kind of frame and the size of the picture. VP9 doesn't need this.
///
/// The answer to a connection offer names the format that both sides will use first.
fn readable_bytes(answer: &str) -> (u8, u8) {
    let video = answer
        .split("\nm=")
        .find(|part| part.starts_with("video "))
        .unwrap_or_default();
    let format = video
        .lines()
        .next()
        .and_then(|line| line.split(' ').nth(3))
        .unwrap_or_default();
    let name = format!("a=rtpmap:{format} VP8/");
    if video.lines().any(|line| line.starts_with(&name)) {
        (10, 3)
    } else {
        (0, 0)
    }
}

#[cfg(test)]
mod tests {
    use super::readable_bytes;

    #[test]
    fn only_vp8_needs_readable_bytes() {
        let answer = |first: &str| {
            format!(
                "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111 96\r\na=rtpmap:111 opus/48000/2\r\n\
                 a=rtpmap:96 VP8/90000\r\nm=video 9 UDP/TLS/RTP/SAVPF {first}\r\n\
                 a=rtpmap:96 VP8/90000\r\na=rtpmap:98 VP9/90000\r\nm=application 9 x y\r\n"
            )
        };
        assert_eq!(readable_bytes(&answer("96 98")), (10, 3));
        assert_eq!(readable_bytes(&answer("98 96")), (0, 0));
        assert_eq!(readable_bytes("v=0\r\n"), (0, 0));
    }
}
