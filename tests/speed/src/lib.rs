// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

//! Runs whole key rounds and seals frames, for `measure.mjs` to stop the time.
#![allow(unsafe_code, reason = "functions with a fixed name need it")]

use std::cell::RefCell;

use bv_crypto::{Invitation, LinkSecret, Role, Session, Stream, SystemEntropy, Timers};

/// Counts instead of giving random numbers. That is why this is only for measuring.
#[unsafe(no_mangle)]
unsafe extern "Rust" fn __getrandom_v03_custom(
    dest: *mut u8,
    len: usize,
) -> Result<(), getrandom::Error> {
    static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(1);
    for at in 0..len {
        let n = NEXT.fetch_add(0x9e37_79b9, std::sync::atomic::Ordering::Relaxed);
        // SAFETY: getrandom promises `len` bytes at `dest`.
        unsafe { dest.add(at).write((n >> 24) as u8) };
    }
    Ok(())
}

thread_local! {
    static PAIR: RefCell<Option<(Session, Session)>> = const { RefCell::new(None) };
}

fn meet() -> (Session, Session) {
    let mut rng = SystemEntropy;
    let [mut helper, mut person] = [Role::Helper, Role::Person].map(|role| {
        Invitation::new(LinkSecret::from_bytes([7; 32]), role)
            .session(Timers::default())
            .unwrap()
    });
    let offer = helper.start(&mut rng).unwrap();
    let answer = person.receive(0, &offer, &mut rng).unwrap().send.unwrap();
    let proof = helper.receive(0, &answer, &mut rng).unwrap().send.unwrap();
    let done = person.receive(0, &proof, &mut rng).unwrap().send.unwrap();
    helper.receive(0, &done, &mut rng).unwrap();
    assert_eq!(person.confirm(&helper.code().unwrap()), Ok(true));
    (helper, person)
}

/// Both sides of `times` first key rounds.
#[unsafe(no_mangle)]
pub extern "C" fn rounds(times: u32) {
    for _ in 0..times {
        let pair = meet();
        PAIR.with_borrow_mut(|old| *old = Some(pair));
    }
}

/// Seals `times` frames of `size` bytes and opens them again.
#[unsafe(no_mangle)]
pub extern "C" fn frames(times: u32, size: usize) {
    PAIR.with_borrow_mut(|pair| {
        let (helper, person) = pair.get_or_insert_with(meet);
        let mut frame = vec![7; size];
        for _ in 0..times {
            person.seal(0, Stream::Screen, 0, &mut frame).unwrap();
            helper.open(0, Stream::Screen, &mut frame).unwrap();
        }
        assert_eq!(frame, vec![7; size]);
    });
}
