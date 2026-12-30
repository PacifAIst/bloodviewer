// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

//! The part of `BloodViewer` that holds the link and the keys.
//!
//! It runs in a worker, apart from the page. The page gives it an [`Order`] and gets a [`Report`]
//! back, but never a key. Everything that leaves the browser is written and sealed here: the
//! handshake, the key rounds, short messages, and every frame of picture and sound.
//!
//! [`Cipher`] has the rules and knows nothing about browsers. `browser` connects it to one.
//! It comes from tailzap, by the same author.

#[cfg(target_arch = "wasm32")]
mod browser;
mod bytes;
mod cipher;
mod letter;
mod talk;

pub use cipher::Cipher;
pub use talk::{Checked, Order, Refusal, Report};
