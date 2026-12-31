// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

//! What the page and the worker that holds the keys say to each other. `web/keys.js` is the other end.

use crate::bytes::{nothing, number, one_part, one_text, pack, parts, text};

/// From the page to the cipher.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Order {
    /// Make a new link. This side is the helper.
    Invite,
    /// Use this link: the text after the `#`.
    Open {
        /// Whether this side has made the link, and has only loaded the page again.
        helper: bool,
        /// The text after the `#`.
        fragment: String,
    },
    /// The other one is here. Start over with new keys.
    Begin,
    /// This browser's connection details.
    Details {
        /// The number of the offer. An answer carries the number of the offer that it answers.
        number: u32,
        /// The details, as the browser wrote them.
        text: String,
    },
    /// One more address where this browser can be reached.
    Address(String),
    /// The connection is lost. Ask the helper's side to look for a new way.
    Reroute,
    /// A letter has come from the room.
    FromRoom(Vec<u8>),
    /// A message has come through the session's own channel.
    FromChannel(Vec<u8>),
    /// A short message for the other side.
    Say(Vec<u8>),
    /// What the person has typed as the code.
    Typed(String),
    /// It is over. Forget the link and every key.
    End,
    /// Person: from now on, no picture of the screen may leave (true), or it may again (false).
    Hide(bool),
    /// Helper: a movement, a click or a key for the other computer.
    Control(Vec<u8>),
}

/// From the cipher to the page.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Report {
    /// The cipher is running.
    Ready,
    /// The link is good.
    Link {
        /// Whether this side has made it.
        helper: bool,
        /// The text after the `#`.
        fragment: String,
        /// The name of the room.
        room: String,
    },
    /// The link is damaged, or made by a newer version.
    BadLink {
        /// Whether a newer version has made it.
        newer: bool,
    },
    /// Give this letter to the room.
    ToRoom(Vec<u8>),
    /// Send this through the session's own channel.
    ToChannel(Vec<u8>),
    /// The other browser's connection details.
    Details {
        /// The number of the offer that this is, or answers.
        number: u32,
        /// The details, as the browser wrote them.
        text: String,
    },
    /// One more address where the other browser can be reached.
    Address(String),
    /// The other side has lost the connection and asks for a new way.
    Reroute,
    /// Both sides have switched to a new key.
    NewKey {
        /// 1 for the first key of a session.
        number: u32,
        /// Six digits for the helper to read aloud. Empty on the person's side.
        code: String,
    },
    /// What became of the code that was typed.
    Checked(Checked),
    /// A short message from the other side.
    Said(Vec<u8>),
    /// The session is over, and all keys are gone.
    Refused(Refusal),
    /// Person: a movement, a click or a key from the helper. It never comes before the right code, nor
    /// while the screen is hidden.
    Control(Vec<u8>),
    /// One second has passed. Browsers slow down the timers of pages in the background, but not
    /// those of workers.
    Second,
}

/// What became of a typed code.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Checked {
    /// These are not six digits. It didn't count.
    NotSix = 0,
    /// Six digits, but not the right ones.
    Wrong = 1,
    /// The right ones. From now on the screen may leave.
    Right = 2,
}

/// Why a session was ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    /// The other side doesn't hold the same keys. Somebody may be in between.
    Keys = 0,
    /// Too many wrong codes.
    Code = 1,
    /// The link has seen too many handshakes.
    Link = 2,
}

impl Order {
    /// Writes the order as bytes. The page does this in JavaScript, so this is for tests.
    #[must_use]
    pub fn pack(&self) -> Vec<u8> {
        match self {
            Self::Invite => pack(0, &[]),
            Self::Open { helper, fragment } => {
                pack(1, &[&[u8::from(*helper)], fragment.as_bytes()])
            }
            Self::Begin => pack(2, &[]),
            Self::Details { number, text } => pack(3, &[&number.to_le_bytes(), text.as_bytes()]),
            Self::Address(text) => pack(4, &[text.as_bytes()]),
            Self::Reroute => pack(5, &[]),
            Self::FromRoom(message) => pack(6, &[message]),
            Self::FromChannel(message) => pack(7, &[message]),
            Self::Say(message) => pack(8, &[message]),
            Self::Typed(text) => pack(9, &[text.as_bytes()]),
            Self::End => pack(10, &[]),
            Self::Hide(hide) => pack(11, &[&[u8::from(*hide)]]),
            Self::Control(message) => pack(12, &[message]),
        }
    }

    /// Reads an order.
    #[must_use]
    pub fn unpack(message: &[u8]) -> Option<Self> {
        Some(match message.first()? {
            0 => nothing(message).map(|()| Self::Invite)?,
            1 => {
                let [helper, fragment] = parts(message)?;
                Self::Open {
                    helper: flag(helper)?,
                    fragment: text(fragment)?,
                }
            }
            2 => nothing(message).map(|()| Self::Begin)?,
            3 => {
                let [which, details] = parts(message)?;
                Self::Details {
                    number: number(which)?,
                    text: text(details)?,
                }
            }
            4 => Self::Address(one_text(message)?),
            5 => nothing(message).map(|()| Self::Reroute)?,
            6 => Self::FromRoom(one_part(message)?),
            7 => Self::FromChannel(one_part(message)?),
            8 => Self::Say(one_part(message)?),
            9 => Self::Typed(one_text(message)?),
            10 => nothing(message).map(|()| Self::End)?,
            11 => Self::Hide(flag(&one_part(message)?)?),
            12 => Self::Control(one_part(message)?),
            _ => return None,
        })
    }
}

/// Yes or no. Nothing else is read as either.
fn flag(byte: &[u8]) -> Option<bool> {
    match byte {
        [0] => Some(false),
        [1] => Some(true),
        _ => None,
    }
}

impl Report {
    /// Writes the report as bytes.
    #[must_use]
    pub fn pack(&self) -> Vec<u8> {
        match self {
            Self::Ready => pack(0, &[]),
            Self::Link {
                helper,
                fragment,
                room,
            } => pack(
                1,
                &[&[u8::from(*helper)], fragment.as_bytes(), room.as_bytes()],
            ),
            Self::BadLink { newer } => pack(2, &[&[u8::from(*newer)]]),
            Self::ToRoom(message) => pack(3, &[message]),
            Self::ToChannel(message) => pack(4, &[message]),
            Self::Details { number, text } => pack(5, &[&number.to_le_bytes(), text.as_bytes()]),
            Self::Address(text) => pack(6, &[text.as_bytes()]),
            Self::Reroute => pack(7, &[]),
            Self::NewKey { number, code } => pack(8, &[&number.to_le_bytes(), code.as_bytes()]),
            Self::Checked(what) => pack(9, &[&[*what as u8]]),
            Self::Said(message) => pack(10, &[message]),
            Self::Refused(why) => pack(11, &[&[*why as u8]]),
            Self::Second => pack(12, &[]),
            Self::Control(message) => pack(13, &[message]),
        }
    }
}

#[cfg(test)]
mod tests {
    use proptest::prelude::*;

    use super::*;

    #[test]
    fn orders_come_out_as_they_went_in() {
        let (text, bytes) = ("v=0 é 猫".to_owned(), vec![0, 1, 255]);
        for order in [
            Order::Invite,
            Order::Open {
                helper: true,
                fragment: text.clone(),
            },
            Order::Open {
                helper: false,
                fragment: String::new(),
            },
            Order::Begin,
            Order::Details {
                number: 70_000,
                text: text.clone(),
            },
            Order::Address(String::new()),
            Order::Reroute,
            Order::FromRoom(bytes.clone()),
            Order::FromChannel(Vec::new()),
            Order::Say(bytes),
            Order::Typed(text),
            Order::End,
            Order::Hide(true),
            Order::Hide(false),
            Order::Control(vec![1, 2, 3]),
        ] {
            assert_eq!(Order::unpack(&order.pack()), Some(order));
        }
        // Whoever has made the link is the helper, so nothing else may be read as a yes or a no.
        assert_eq!(Order::unpack(&pack(1, &[&[2], b"x"])), None);
        for unclear in [&[][..], &[2], &[0, 0]] {
            assert_eq!(Order::unpack(&pack(11, &[unclear])), None);
        }
    }

    #[test]
    fn reports_have_the_bytes_that_the_page_expects() {
        let bytes = |report: Report| report.pack();
        assert_eq!(bytes(Report::Ready), [0]);
        assert_eq!(
            bytes(Report::Link {
                helper: true,
                fragment: "ab".to_owned(),
                room: "c".to_owned()
            }),
            [1, 1, 0, 0, 0, 1, 2, 0, 0, 0, b'a', b'b', 1, 0, 0, 0, b'c']
        );
        assert_eq!(bytes(Report::BadLink { newer: true }), [2, 1, 0, 0, 0, 1]);
        assert_eq!(bytes(Report::ToRoom(vec![7])), [3, 1, 0, 0, 0, 7]);
        assert_eq!(bytes(Report::ToChannel(vec![7])), [4, 1, 0, 0, 0, 7]);
        assert_eq!(
            bytes(Report::Details {
                number: 258,
                text: "x".to_owned()
            }),
            [5, 4, 0, 0, 0, 2, 1, 0, 0, 1, 0, 0, 0, b'x']
        );
        assert_eq!(
            bytes(Report::Address("x".to_owned())),
            [6, 1, 0, 0, 0, b'x']
        );
        assert_eq!(bytes(Report::Reroute), [7]);
        assert_eq!(
            bytes(Report::NewKey {
                number: 1,
                code: String::new()
            }),
            [8, 4, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]
        );
        for (checked, byte) in [
            (Checked::NotSix, 0),
            (Checked::Wrong, 1),
            (Checked::Right, 2),
        ] {
            assert_eq!(bytes(Report::Checked(checked)), [9, 1, 0, 0, 0, byte]);
        }
        assert_eq!(bytes(Report::Said(vec![7])), [10, 1, 0, 0, 0, 7]);
        for (why, byte) in [(Refusal::Keys, 0), (Refusal::Code, 1), (Refusal::Link, 2)] {
            assert_eq!(bytes(Report::Refused(why)), [11, 1, 0, 0, 0, byte]);
        }
        assert_eq!(bytes(Report::Second), [12]);
        assert_eq!(bytes(Report::Control(vec![7])), [13, 1, 0, 0, 0, 7]);
    }

    proptest! {
        #[test]
        fn noise_never_crashes(noise in proptest::collection::vec(any::<u8>(), 0..80)) {
            if let Some(order) = Order::unpack(&noise) {
                prop_assert_eq!(order.pack(), noise);
            }
        }
    }
}
