// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

//! Records one whole session with fixed random numbers in `vectors/bloodviewer-v1.json`, and checks that
//! the code still produces exactly the same bytes. `vectors/check.py` recomputes the file from the
//! written protocol, without any code from here.
//!
//! After a deliberate change of the protocol: `UPDATE_VECTORS=1 cargo test --test vectors`.

use std::fmt::Write as _;
use std::path::PathBuf;

use bv_crypto::{Entropy, Invitation, LinkSecret, Role, Stream, Timers};
use serde_json::{Value, json};

/// Counts upwards instead of giving random numbers, and writes down what it gave.
#[derive(Default)]
struct Counting {
    next: u8,
    given: Vec<String>,
}

impl Entropy for Counting {
    fn fill(&mut self, out: &mut [u8]) {
        for byte in out.iter_mut() {
            *byte = self.next;
            self.next = self.next.wrapping_add(1);
        }
        self.given.push(hex(out));
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().fold(String::new(), |mut out, byte| {
        write!(out, "{byte:02x}").unwrap();
        out
    })
}

#[test]
fn the_protocol_has_not_changed() {
    let details = [
        b"connection details of the helper".as_slice(),
        b"connection details of the person".as_slice(),
    ];
    let mut rng = Counting::default();
    let secret = std::array::from_fn(|at| 0xf0 ^ at.to_le_bytes()[0]);
    let link = LinkSecret::from_bytes(secret);
    let begin = |role| {
        Invitation::new(LinkSecret::from_bytes(secret), role)
            .session(Timers::default())
            .unwrap()
    };
    let (mut helper, mut person) = (begin(Role::Helper), begin(Role::Person));
    let hello = person.seal_signal(b"hello", &mut rng).unwrap();
    assert_eq!(helper.open_signal(0, &hello).unwrap(), b"hello");
    for side in [&mut helper, &mut person] {
        for seen in details {
            side.bind(seen).unwrap();
        }
    }
    let (mut rounds, mut frames) = (Vec::new(), Vec::new());
    for number in 1..=2_u32 {
        let now = u64::from(number - 1) * 120_000;
        let offer = match number {
            1 => helper.start(&mut rng).unwrap(),
            _ => helper.tick(now, &mut rng).unwrap().unwrap(),
        };
        let answer = person.receive(now, &offer, &mut rng).unwrap().send.unwrap();
        let proof = helper
            .receive(now, &answer, &mut rng)
            .unwrap()
            .send
            .unwrap();
        let done = person.receive(now, &proof, &mut rng).unwrap().send.unwrap();
        assert!(helper.receive(now, &done, &mut rng).unwrap().switched);
        rounds.push(json!({
            "offer": hex(&offer), "answer": hex(&answer), "proof": hex(&proof), "done": hex(&done),
        }));
        if number == 1 {
            assert_eq!(person.confirm(&helper.code().unwrap()), Ok(true));
        }
        for (from_helper, kind, stream, clear) in [
            (true, "sound", Stream::Sound, 0),
            (true, "data", Stream::Data, 0),
            (true, "control", Stream::Control, 0),
            (true, "control", Stream::Control, 0),
            (false, "sound", Stream::Sound, 0),
            (false, "screen", Stream::Screen, 3),
            (false, "screen", Stream::Screen, 10),
            (false, "data", Stream::Data, 0),
        ] {
            let (from, to, name) = if from_helper {
                (&mut helper, &mut person, "helper")
            } else {
                (&mut person, &mut helper, "person")
            };
            let plain = format!("{kind} of the {name} with key {number}").into_bytes();
            let mut sealed = plain.clone();
            from.seal(now, stream, clear, &mut sealed).unwrap();
            frames.push(json!({
                "from": name, "stream": kind, "key": number, "clear": clear,
                "plain": hex(&plain), "sealed": hex(&sealed),
            }));
            to.open(now, stream, &mut sealed).unwrap();
            assert_eq!(sealed, plain);
        }
    }
    let later = person.seal_signal(b"another route", &mut rng).unwrap();
    assert_eq!(helper.open_signal(0, &later).unwrap(), b"another route");
    let now = json!({
        "about": "One session with fixed random numbers. See docs/PROTOCOL.md and vectors/check.py.",
        "link": { "secret": hex(link.as_bytes()), "fragment": link.to_fragment(), "room": link.room_id() },
        "details": { "helper": hex(details[0]), "person": hex(details[1]) },
        "random": rng.given,
        "hello": hex(&hello),
        "rounds": rounds,
        "code": helper.code().unwrap(),
        "frames": frames,
        "later": hex(&later),
    });
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../vectors/bloodviewer-v1.json");
    if std::env::var_os("UPDATE_VECTORS").is_some() {
        std::fs::write(&path, format!("{now:#}\n")).unwrap();
    }
    let recorded: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    assert!(
        now == recorded,
        "the bytes on the wire are different from vectors/bloodviewer-v1.json"
    );
}
