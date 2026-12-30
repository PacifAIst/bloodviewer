// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

//! The encryption of `BloodViewer`.
//!
//! Everything here is pure computation: no network, no clock, no browser. The caller passes in the
//! time and the random numbers, so every rule can be tested on any computer.
//!
//! - [`LinkSecret`]: the 32 random bytes that travel in the link, and nowhere else.
//! - [`Invitation`]: one side of a link. It makes the sessions, and only a few of them.
//! - [`Session`]: one helper and one person. It seals the handshake so that the server in the middle
//!   can't read it, agrees on a fresh X25519 + ML-KEM-1024 key every two minutes, and encrypts every
//!   picture, sound, message and click with it.
//!
//! It also keeps three promises that a mistake in the page can't break:
//!
//! 1. The screen only goes from the person to the helper, and control only the other way.
//! 2. Before the person has typed the right code, no picture and no sound of theirs leaves, and
//!    no click is obeyed.
//! 3. Nobody can try codes: a wrong proof or three wrong codes end the session for good, and one
//!    link sees eight handshakes at most.
//!
//! X25519, ML-KEM and ChaCha20-Poly1305 come from existing libraries. Only the protocol around
//! them is written here. It comes from tailzap, by the same author. `docs/PROTOCOL.md` describes
//! every byte of it.

mod entropy;
mod error;
mod frames;
mod hybrid;
mod invitation;
mod kdf;
mod link;
mod session;
mod signal;

pub use entropy::{Entropy, SystemEntropy};
pub use error::{Error, LinkError};
pub use frames::{OVERHEAD, Stream};
pub use invitation::{HANDSHAKES, Invitation};
pub use link::LinkSecret;
pub use session::{CODE_TRIES, Reply, Session, Timers};

/// The two sides of a session. They are fixed by who made the link, not by who comes first, so
/// nobody can turn the one who needs help into the one who controls.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    /// Who made the link, sees the screen and may be allowed to control it. Starts every key round.
    Helper,
    /// Who opened the link and shows the screen. Answers, and types the code.
    Person,
}

impl Role {
    /// The names of what this side sends and what it receives.
    fn directions(self) -> (&'static str, &'static str) {
        match self {
            Self::Helper => ("h2p", "p2h"),
            Self::Person => ("p2h", "h2p"),
        }
    }

    fn other(self) -> Self {
        match self {
            Self::Helper => Self::Person,
            Self::Person => Self::Helper,
        }
    }
}
