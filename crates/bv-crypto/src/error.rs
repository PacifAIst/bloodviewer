// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

use std::fmt;

/// Why a message or frame was refused.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Error {
    /// The message is too short, too long or of an unknown kind.
    Malformed,
    /// The message is valid but not expected now.
    OutOfOrder,
    /// The other side does not hold the same keys. The session must end.
    Untrusted,
    /// The frame does not decrypt.
    Undecryptable,
    /// The frame was seen before.
    Replayed,
    /// There is no key yet, or it is too old to use.
    NoKey,
    /// This side never sends or takes such a thing: a helper has no screen to show here, and
    /// nobody controls a helper.
    Forbidden,
    /// The person has not typed the right code yet.
    Unconfirmed,
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Malformed => "malformed message",
            Self::OutOfOrder => "message out of order",
            Self::Untrusted => "the other side does not hold the same keys",
            Self::Undecryptable => "frame does not decrypt",
            Self::Replayed => "frame seen before",
            Self::NoKey => "no usable key",
            Self::Forbidden => "not for this side",
            Self::Unconfirmed => "the code has not been typed yet",
        })
    }
}

impl std::error::Error for Error {}

/// What is wrong with a link.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LinkError {
    /// Part of the link is missing, or a character changed.
    Damaged,
    /// The link was made by a newer version of `BloodViewer`.
    Newer,
}

impl fmt::Display for LinkError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Damaged => "this link is damaged or incomplete",
            Self::Newer => "this link needs a newer version of BloodViewer",
        })
    }
}

impl std::error::Error for LinkError {}
