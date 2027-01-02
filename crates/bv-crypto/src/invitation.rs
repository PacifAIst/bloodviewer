// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

use crate::{Error, LinkSecret, Role, Session, Timers};

/// So many handshakes one link may see. A lost connection needs a second one now and then.
pub const HANDSHAKES: u8 = 8;

/// One side of an invitation: the link, and how many more handshakes it may see.
///
/// Someone who holds the link and controls the server could sit in between and try until both sides
/// have the same six digits. That takes about a million handshakes, so a few are enough for bad luck
/// and too few for that: 8 on each side make 15 comparisons. This is the only way to make a
/// [`Session`], so nothing can go around it.
pub struct Invitation {
    secret: LinkSecret,
    role: Role,
    left: u8,
}

impl Invitation {
    /// Whoever made the link is the helper. Whoever opened it is the person.
    #[must_use]
    pub fn new(secret: LinkSecret, role: Role) -> Self {
        Self {
            secret,
            role,
            left: HANDSHAKES,
        }
    }

    /// Starts over with new keys, because the other side is here (again).
    ///
    /// # Errors
    ///
    /// [`Error::Untrusted`] after too many handshakes. Only a new link helps then.
    pub fn session(&mut self, timers: Timers) -> Result<Session, Error> {
        self.left = self.left.checked_sub(1).ok_or(Error::Untrusted)?;
        Ok(Session::new(&self.secret, self.role, timers))
    }
}

impl std::fmt::Debug for Invitation {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Invitation({:?}, {} left)", self.role, self.left)
    }
}
