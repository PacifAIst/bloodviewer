// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Loads the program that holds the keys, in a worker. It is written in Rust: crates/bv-cipher.
import init from "./bv_cipher.js";
await init();
