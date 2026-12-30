// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

//! One session: agrees on keys, replaces them every two minutes, and encrypts with them.
//!
//! ```text
//! Helper                                Person
//! | -- OFFER  commit | x25519 | ml-kem --> |
//! | <- ANSWER x25519 | ml-kem | proof ---- |
//! | -- PROOF  nonce | proof -------------> |  the person's side switches to the new key
//! | <- DONE ------------------------------ |  the helper's side switches too
//! |                                        |
//! |    reads six digits aloud . . . . . .  |  types them, and only then the screen leaves
//! ```

use std::mem;

use zeroize::{Zeroize, Zeroizing};

use crate::entropy::{Entropy, random};
use crate::frames::{Epoch, ROUND, Stream, mark_of};
use crate::hybrid::{self, ANSWER, OFFER, Private, Shared};
use crate::kdf::{Root, Transcript, derive, expand, hash, same};
use crate::signal::Seal;
use crate::{Error, LinkSecret, Role};

const COMMIT: usize = 32;
const NONCE: usize = 32;
const PROOF: usize = 32;
const HEADER: usize = 1 + 4;

/// So many wrong codes end the session.
pub const CODE_TRIES: u8 = 3;

/// The four messages of a key round.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Offer = 1,
    Answer = 2,
    Proof = 3,
    Done = 4,
}

/// When keys are replaced, in milliseconds.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Timers {
    /// The helper's side starts a new round when the key is this old.
    pub rotate: u64,
    /// Nothing more is sent with a key this old.
    pub stop: u64,
    /// After a switch, the old key stays this long for frames that arrive late.
    pub keep: u64,
}

impl Default for Timers {
    fn default() -> Self {
        Self {
            rotate: 120_000,
            stop: 180_000,
            keep: 10_000,
        }
    }
}

/// What to do after a message of a key round.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Reply {
    /// Send this to the other side.
    pub send: Option<Vec<u8>>,
    /// This side has just switched to a new key.
    pub switched: bool,
}

/// One session between a helper and a person.
pub struct Session {
    role: Role,
    timers: Timers,
    root: Root,
    transcript: Transcript,
    round: Round,
    current: Option<Epoch>,
    previous: Option<Epoch>,
    code: Option<u32>,
    /// Person: how many more wrong codes are allowed. `None` once the right one was typed.
    tries: Option<u8>,
    by_link: Option<Seal>,
    by_keys: Option<Seal>,
}

enum Round {
    /// No round in progress.
    Idle,
    /// The helper's side has sent its keys and waits for the answer.
    Offered {
        private: Box<Private>,
        offer: Vec<u8>,
        nonce: Zeroizing<[u8; NONCE]>,
    },
    /// The new keys are ready, but the other side still has to prove that it holds them too.
    Agreed(Box<Agreed>),
    /// Someone else was on the line. Nothing works any more.
    Failed,
}

struct Agreed {
    epoch: Epoch,
    root: Root,
    transcript: Transcript,
    /// Person: what the helper's side has committed to.
    commit: [u8; COMMIT],
    /// The security code and the seal for the rest of the session. Only the first round makes them.
    code: Option<u32>,
    seal: Option<Seal>,
}

impl Session {
    /// Prepares a session for the two who hold this link.
    pub(crate) fn new(secret: &LinkSecret, role: Role, timers: Timers) -> Self {
        let seal = Seal::new(role, |direction| {
            secret.derive("bloodviewer v1 signal", direction)
        });
        Self {
            role,
            timers,
            root: secret.root(),
            transcript: hash("bloodviewer v1 start", &[]),
            round: Round::Idle,
            current: None,
            previous: None,
            code: None,
            tries: (role == Role::Person).then_some(CODE_TRIES),
            by_link: Some(seal),
            by_keys: None,
        }
    }

    /// Ties the first round to something that both sides have seen. Both must do this in the same
    /// order: first the helper's connection details, then the person's.
    ///
    /// # Errors
    ///
    /// Fails after the first round has been agreed.
    pub fn bind(&mut self, seen: &[u8]) -> Result<(), Error> {
        if self.current.is_some() || !matches!(self.round, Round::Idle | Round::Offered { .. }) {
            return Err(Error::OutOfOrder);
        }
        self.transcript = hash("bloodviewer v1 bind", &[&self.transcript, seen]);
        Ok(())
    }

    /// Helper: starts a round now. Returns the message for the other side.
    ///
    /// # Errors
    ///
    /// Fails for the person's side, while another round is in progress, and after a failure.
    pub fn start(&mut self, rng: &mut dyn Entropy) -> Result<Vec<u8>, Error> {
        match self.round {
            Round::Failed => return Err(Error::Untrusted),
            Round::Idle if self.role == Role::Helper => {}
            _ => return Err(Error::OutOfOrder),
        }
        let (private, public) = hybrid::offer(rng);
        let nonce = random::<NONCE>(rng);
        let offer = [commit(nonce.as_slice()).as_slice(), &public].concat();
        let message = self.wrap(Kind::Offer, &offer)?;
        self.round = Round::Offered {
            private: Box::new(private),
            offer,
            nonce,
        };
        Ok(message)
    }

    /// Call this about once a second. Forgets old keys, and returns the helper's next
    /// round when it is due.
    ///
    /// # Errors
    ///
    /// Fails after a failure.
    pub fn tick(&mut self, now: u64, rng: &mut dyn Entropy) -> Result<Option<Vec<u8>>, Error> {
        let Some(current) = &self.current else {
            return Ok(None);
        };
        let age = now.saturating_sub(current.since);
        if age >= self.timers.keep {
            self.previous = None;
        }
        let due = age >= self.timers.rotate && matches!(self.round, Round::Idle);
        if due && self.role == Role::Helper {
            self.start(rng).map(Some)
        } else {
            Ok(None)
        }
    }

    /// Takes a key round message from the other side.
    ///
    /// # Errors
    ///
    /// [`Error::Untrusted`] means that the other side does not hold the same keys. The session is
    /// over then, and nothing works any more.
    pub fn receive(
        &mut self,
        now: u64,
        message: &[u8],
        rng: &mut dyn Entropy,
    ) -> Result<Reply, Error> {
        let before = self.epoch();
        let message = self.unwrap(now, message)?;
        let send = self.step(now, &message, rng).inspect_err(|error| {
            if *error == Error::Untrusted {
                self.fail();
            }
        })?;
        Ok(Reply {
            send,
            switched: self.epoch() != before,
        })
    }

    fn step(
        &mut self,
        now: u64,
        message: &[u8],
        rng: &mut dyn Entropy,
    ) -> Result<Option<Vec<u8>>, Error> {
        let (kind, number, body) = parse(message)?;
        // The first message with a new key makes the helper's side switch, so DONE always comes
        // after the switch.
        if (self.role, kind) == (Role::Helper, Kind::Done)
            && number.checked_add(1) == Some(self.epoch())
        {
            return Ok(None);
        }
        if number != self.epoch() {
            return Err(Error::OutOfOrder);
        }
        match (self.role, kind, mem::replace(&mut self.round, Round::Idle)) {
            (Role::Person, Kind::Offer, Round::Idle) => self.answer(body, rng).map(Some),
            (
                Role::Helper,
                Kind::Answer,
                Round::Offered {
                    private,
                    offer,
                    nonce,
                },
            ) => self.finish(&private, &offer, &nonce, body).map(Some),
            (Role::Person, Kind::Proof, Round::Agreed(agreed)) => {
                self.accept(now, agreed, body).map(Some)
            }
            (_, _, round) => {
                self.round = round;
                Err(Error::OutOfOrder)
            }
        }
    }

    /// Person: takes the helper's keys and answers with its own.
    fn answer(&mut self, offer: &[u8], rng: &mut dyn Entropy) -> Result<Vec<u8>, Error> {
        if offer.len() != COMMIT + OFFER {
            return Err(Error::Malformed);
        }
        let (commit, keys) = offer.split_at(COMMIT);
        let (public, shared) = hybrid::answer(keys, rng)?;
        let mut agreed = self.agree(offer, &public, &shared);
        agreed.commit.copy_from_slice(commit);
        let proof = proof_of_person(&agreed);
        let message = self.wrap(
            Kind::Answer,
            &[public.as_slice(), proof.as_slice()].concat(),
        )?;
        self.round = Round::Agreed(Box::new(agreed));
        Ok(message)
    }

    /// Helper: takes the answer, checks its proof and sends its own.
    fn finish(
        &mut self,
        private: &Private,
        offer: &[u8],
        nonce: &[u8; NONCE],
        answer: &[u8],
    ) -> Result<Vec<u8>, Error> {
        if answer.len() != ANSWER + PROOF {
            return Err(Error::Malformed);
        }
        let (public, proof) = answer.split_at(ANSWER);
        let shared = hybrid::finish(private, public)?;
        let mut agreed = self.agree(offer, public, &shared);
        if !same(proof_of_person(&agreed).as_slice(), proof) {
            return Err(Error::Untrusted);
        }
        if self.current.is_none() {
            agreed.code = Some(security_code(&agreed.transcript, nonce));
        }
        let proof = proof_of_helper(&agreed, nonce);
        let message = self.wrap(Kind::Proof, &[nonce.as_slice(), proof.as_slice()].concat())?;
        self.round = Round::Agreed(Box::new(agreed));
        Ok(message)
    }

    /// Person: checks the helper's proof and switches.
    fn accept(
        &mut self,
        now: u64,
        mut agreed: Box<Agreed>,
        message: &[u8],
    ) -> Result<Vec<u8>, Error> {
        // Whoever got our answer knows which code we are about to show. So this is the one and only
        // try, and anything but a valid proof ends the session. If a wrong length only ended the
        // round, someone in between could start over until the two codes are the same.
        let Some((nonce, proof)) = message.split_at_checked(NONCE) else {
            return Err(Error::Untrusted);
        };
        let honest = same(&commit(nonce), &agreed.commit)
            && same(proof_of_helper(&agreed, nonce).as_slice(), proof);
        if !honest {
            return Err(Error::Untrusted);
        }
        if self.current.is_none() {
            agreed.code = Some(security_code(&agreed.transcript, nonce));
        }
        let number = self.epoch();
        self.switch(now, *agreed);
        self.wrap_as(Kind::Done, number, &[])
    }

    /// Mixes the new secrets into the chain. Every byte that was said goes into the transcript.
    fn agree(&self, offer: &[u8], answer: &[u8], shared: &Shared) -> Agreed {
        let number = self.epoch();
        let transcript = hash(
            "bloodviewer v1 round",
            &[&self.transcript, &number.to_le_bytes(), offer, answer],
        );
        let root: Root = derive(
            self.root.as_slice(),
            shared.as_slice(),
            "bloodviewer v1 root",
            &transcript,
        );
        let seal = self.current.is_none().then(|| {
            Seal::new(self.role, |direction| {
                expand(&root, "bloodviewer v1 session signal", direction)
            })
        });
        Agreed {
            epoch: Epoch::new(number + 1, &root, self.role),
            root,
            transcript,
            commit: [0; COMMIT],
            code: None,
            seal,
        }
    }

    /// Switches to the new key. The one before stays a little longer, but only for receiving.
    fn switch(&mut self, now: u64, mut agreed: Agreed) {
        agreed.epoch.since = now;
        self.previous = self.current.take();
        self.current = Some(agreed.epoch);
        self.root = agreed.root;
        self.transcript = agreed.transcript;
        self.round = Round::Idle;
        self.code = self.code.or(agreed.code);
        if agreed.seal.is_some() {
            self.by_keys = agreed.seal;
        }
    }

    /// Erases every key.
    fn fail(&mut self) {
        self.root = Root::new([0; 64]);
        self.round = Round::Failed;
        self.current = None;
        self.previous = None;
        self.code = None;
        self.by_link = None;
        self.by_keys = None;
    }

    /// Encrypts a frame in place. Its first `clear` bytes stay readable.
    ///
    /// # Errors
    ///
    /// Fails before the first round is complete, when the key is too old, when this side never sends
    /// such a thing, and, for the person's picture and sound, before the right code was typed. The
    /// frame must be dropped then, never sent as it is.
    pub fn seal(
        &mut self,
        now: u64,
        stream: Stream,
        clear: u8,
        frame: &mut Vec<u8>,
    ) -> Result<(), Error> {
        if !stream.is_sent_by(self.role) {
            return Err(Error::Forbidden);
        }
        if stream.reveals() && self.tries.is_some() {
            return Err(Error::Unconfirmed);
        }
        let stop = self.timers.stop;
        match &mut self.current {
            Some(epoch) if now.saturating_sub(epoch.since) < stop => {
                epoch.seal(stream as usize, clear, frame)
            }
            _ => Err(Error::NoKey),
        }
    }

    /// Checks and decrypts a frame in place.
    ///
    /// # Errors
    ///
    /// Fails for frames that were changed, repeated or sealed with a key that is gone, for those
    /// that the other side may never send, and for clicks before the right code was typed. The
    /// content of `frame` is useless then.
    pub fn open(&mut self, now: u64, stream: Stream, frame: &mut Vec<u8>) -> Result<(), Error> {
        if !stream.is_sent_by(self.role.other()) {
            return Err(Error::Forbidden);
        }
        self.open_stream(now, stream as usize, frame)?;
        // Only after opening, so that its number is used up. Nobody can keep an early click and
        // deliver it later.
        if stream == Stream::Control && self.tries.is_some() {
            frame.zeroize();
            return Err(Error::Unconfirmed);
        }
        Ok(())
    }

    fn open_stream(&mut self, now: u64, stream: usize, frame: &mut Vec<u8>) -> Result<(), Error> {
        let mark = mark_of(frame)?;
        // The person's side only seals with the new key after the helper's proof, so the first such
        // frame completes the round for the helper.
        if let (Role::Helper, Round::Agreed(next)) = (self.role, &mut self.round)
            && next.epoch.mark() == mark
        {
            next.epoch.open(stream, frame)?;
            self.complete(now);
            return Ok(());
        }
        let age = self
            .current
            .as_ref()
            .map_or(0, |epoch| now.saturating_sub(epoch.since));
        // The other side switched a moment earlier or later, so allow for that.
        let limit = self.timers.stop + self.timers.keep;
        if let Some(epoch) = self.current.as_mut().filter(|epoch| epoch.mark() == mark) {
            // Key rounds go on after the stop. They are the only way to get a new key.
            if age < limit || stream == ROUND {
                return epoch.open(stream, frame);
            }
        }
        match self.previous.as_mut().filter(|epoch| epoch.mark() == mark) {
            Some(epoch) if age < self.timers.keep => epoch.open(stream, frame),
            _ => Err(Error::NoKey),
        }
    }

    /// Helper: the other side has proven that it uses the new key, so switch too.
    fn complete(&mut self, now: u64) {
        if let Round::Agreed(agreed) = mem::replace(&mut self.round, Round::Idle) {
            self.switch(now, *agreed);
        }
    }

    /// Seals a handshake message, so that the server that carries it can't read it.
    ///
    /// # Errors
    ///
    /// Fails after a failure.
    pub fn seal_signal(&mut self, message: &[u8], rng: &mut dyn Entropy) -> Result<Vec<u8>, Error> {
        match (&mut self.by_keys, &mut self.by_link) {
            (Some(seal), _) | (None, Some(seal)) => seal.seal(message, rng),
            (None, None) => Err(Error::Untrusted),
        }
    }

    /// Opens a handshake message from the other side.
    ///
    /// The link is enough to open messages until the other side uses the keys of the session. From
    /// then on only this one device can send messages, and nobody else who holds the link.
    ///
    /// # Errors
    ///
    /// Fails for messages that were changed, repeated or sealed with other keys.
    pub fn open_signal(&mut self, now: u64, sealed: &[u8]) -> Result<Vec<u8>, Error> {
        if let (Role::Helper, Round::Agreed(next)) = (self.role, &mut self.round)
            && let Some(seal) = &mut next.seal
            && let Ok(message) = seal.open(sealed)
        {
            self.complete(now);
            self.by_link = None;
            return Ok(message);
        }
        if let Some(seal) = &mut self.by_keys {
            match seal.open(sealed) {
                Err(Error::Undecryptable) => {}
                Err(error) => return Err(error),
                Ok(message) => {
                    self.by_link = None;
                    return Ok(message);
                }
            }
        }
        self.by_link
            .as_mut()
            .ok_or(Error::Undecryptable)?
            .open(sealed)
    }

    /// The number of the key in use. 0 means that there is none yet.
    #[must_use]
    pub fn epoch(&self) -> u32 {
        self.current.as_ref().map_or(0, |epoch| epoch.number)
    }

    /// Helper: six digits to read aloud. The person's side never gives them out, because the person
    /// has to hear them. If they could be copied from the screen, they would prove nothing.
    #[must_use]
    pub fn code(&self) -> Option<String> {
        self.code
            .filter(|_| self.role == Role::Helper)
            .map(|code| format!("{:03} {:03}", code / 1000, code % 1000))
    }

    /// Person: checks the digits that the helper has read aloud. If they are right, nobody is in
    /// between, and from now on picture and sound may leave and clicks are let in.
    ///
    /// Returns whether they were right. Spaces, dashes and wide digits (`１２３`) are fine.
    ///
    /// # Errors
    ///
    /// - [`Error::Malformed`] if these are not six digits. That doesn't count as a try.
    /// - [`Error::NoKey`] before the first round is complete.
    /// - [`Error::OutOfOrder`] for the helper, and after the right code.
    /// - [`Error::Untrusted`] after the last wrong try. The session is over then.
    pub fn confirm(&mut self, typed: &str) -> Result<bool, Error> {
        if matches!(self.round, Round::Failed) {
            return Err(Error::Untrusted);
        }
        let tries = self.tries.ok_or(Error::OutOfOrder)?;
        let code = self.code.ok_or(Error::NoKey)?;
        if digits(typed)? == code {
            self.tries = None;
            return Ok(true);
        }
        let left = tries.saturating_sub(1);
        self.tries = Some(left);
        if left == 0 {
            self.fail();
            return Err(Error::Untrusted);
        }
        Ok(false)
    }

    /// Whether the person has typed the right code. The helper's side can't know, and says no.
    #[must_use]
    pub fn confirmed(&self) -> bool {
        self.role == Role::Person && self.tries.is_none() && self.code.is_some()
    }

    /// Adds the header, and seals the message if there is a key already.
    fn wrap(&mut self, kind: Kind, body: &[u8]) -> Result<Vec<u8>, Error> {
        self.wrap_as(kind, self.epoch(), body)
    }

    fn wrap_as(&mut self, kind: Kind, number: u32, body: &[u8]) -> Result<Vec<u8>, Error> {
        let mut message = [&[kind as u8], number.to_le_bytes().as_slice(), body].concat();
        if let Some(epoch) = &mut self.current {
            epoch.seal(ROUND, 0, &mut message)?;
        }
        Ok(message)
    }

    /// Opens the message if it has to be sealed. Only the first round starts without a key.
    fn unwrap(&mut self, now: u64, message: &[u8]) -> Result<Vec<u8>, Error> {
        let mut message = message.to_vec();
        let agreed = matches!(self.round, Round::Agreed(_)) && self.role == Role::Helper;
        if matches!(self.round, Round::Failed) {
            return Err(Error::Untrusted);
        }
        if self.current.is_some() || agreed {
            self.open_stream(now, ROUND, &mut message)?;
        }
        Ok(message)
    }
}

fn parse(message: &[u8]) -> Result<(Kind, u32, &[u8]), Error> {
    if message.len() < HEADER {
        return Err(Error::Malformed);
    }
    let (header, body) = message.split_at(HEADER);
    let kind = match header[0] {
        1 => Kind::Offer,
        2 => Kind::Answer,
        3 => Kind::Proof,
        4 => Kind::Done,
        _ => return Err(Error::Malformed),
    };
    let number = header[1..].try_into().map_err(|_| Error::Malformed)?;
    Ok((kind, u32::from_le_bytes(number), body))
}

/// The helper's side commits to its nonce before it sees the answer, and reveals it after. Without
/// this, someone in between could try a million answers until both sides have the same code.
fn commit(nonce: &[u8]) -> [u8; COMMIT] {
    let mut out = [0; COMMIT];
    out.copy_from_slice(&hash("bloodviewer v1 commit", &[nonce])[..COMMIT]);
    out
}

fn proof_of_person(agreed: &Agreed) -> Zeroizing<[u8; PROOF]> {
    expand(
        &agreed.root,
        "bloodviewer v1 proof person",
        &agreed.transcript,
    )
}

fn proof_of_helper(agreed: &Agreed, nonce: &[u8]) -> Zeroizing<[u8; PROOF]> {
    expand(
        &agreed.root,
        "bloodviewer v1 proof helper",
        &[agreed.transcript.as_slice(), nonce].concat(),
    )
}

fn security_code(transcript: &Transcript, nonce: &[u8]) -> u32 {
    let input = [transcript.as_slice(), nonce].concat();
    let digits: Zeroizing<[u8; 8]> =
        derive(b"bloodviewer v1 code", &input, "bloodviewer v1 code", b"");
    u32::try_from(u64::from_le_bytes(*digits) % 1_000_000).expect("less than a million")
}

/// Reads six digits, also with spaces or dashes between them, or as wide digits, which Chinese and
/// Japanese keyboards write.
fn digits(typed: &str) -> Result<u32, Error> {
    let (mut code, mut count) = (0, 0);
    for letter in typed.chars() {
        let digit = match letter {
            '0'..='9' => u32::from(letter) - u32::from('0'),
            '０'..='９' => u32::from(letter) - u32::from('０'),
            '-' | '–' => continue,
            _ if letter.is_whitespace() => continue,
            _ => return Err(Error::Malformed),
        };
        count += 1;
        if count > 6 {
            return Err(Error::Malformed);
        }
        code = code * 10 + digit;
    }
    if count == 6 {
        Ok(code)
    } else {
        Err(Error::Malformed)
    }
}

impl std::fmt::Debug for Session {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Session({:?}, epoch {})", self.role, self.epoch())
    }
}
