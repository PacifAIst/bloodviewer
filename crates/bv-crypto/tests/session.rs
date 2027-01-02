// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

//! Whole sessions between a helper and a person, honest and otherwise.

use std::cell::Cell;

use bv_crypto::Stream::{Control, Data, Screen, Sound};
use bv_crypto::{
    CODE_TRIES, Entropy, Error, HANDSHAKES, Invitation, LinkError, LinkSecret, OVERHEAD, Reply,
    Role, Session, Stream, Timers,
};
use proptest::prelude::*;

/// Random numbers that are the same in every run. Never use this outside tests.
struct Fixed(u64);

impl Entropy for Fixed {
    fn fill(&mut self, out: &mut [u8]) {
        for byte in out {
            self.0 = self
                .0
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888);
            *byte = self.0.to_le_bytes()[7];
        }
    }
}

const STREAMS: [Stream; 4] = [Sound, Screen, Data, Control];
const FROM_HELPER: [Stream; 3] = [Sound, Data, Control];
const FROM_PERSON: [Stream; 3] = [Sound, Screen, Data];
const MINUTE: u64 = 60_000;

fn session(link: u8, role: Role) -> Session {
    let link = LinkSecret::from_bytes([link; 32]);
    let mut invitation = Invitation::new(link, role);
    invitation.session(Timers::default()).unwrap()
}

/// Two sessions that share a link, before any message.
fn pair() -> (Session, Session, Fixed) {
    let (mut helper, mut person) = (session(7, Role::Helper), session(7, Role::Person));
    for side in [&mut helper, &mut person] {
        side.bind(b"offer").unwrap();
        side.bind(b"answer").unwrap();
    }
    (helper, person, Fixed(1))
}

/// Carries `offer` and everything after it between the two sides.
fn round(helper: &mut Session, person: &mut Session, rng: &mut Fixed, now: u64, offer: &[u8]) {
    let answer = person.receive(now, offer, rng).unwrap().send.unwrap();
    let proof = helper.receive(now, &answer, rng).unwrap().send.unwrap();
    let done = person.receive(now, &proof, rng).unwrap();
    assert!(done.switched);
    let end = helper.receive(now, &done.send.unwrap(), rng).unwrap();
    assert_eq!(
        end,
        Reply {
            send: None,
            switched: true
        }
    );
    assert_eq!(helper.epoch(), person.epoch());
}

/// Two sessions with a key since time 0, but nobody has typed the code yet.
fn met() -> (Session, Session, Fixed) {
    let (mut helper, mut person, mut rng) = pair();
    let offer = helper.start(&mut rng).unwrap();
    round(&mut helper, &mut person, &mut rng, 0, &offer);
    (helper, person, rng)
}

/// The same, and the person has typed the code.
fn trusted() -> (Session, Session, Fixed) {
    let (helper, mut person, rng) = met();
    assert_eq!(person.confirm(&helper.code().unwrap()), Ok(true));
    (helper, person, rng)
}

fn sealed(from: &mut Session, now: u64, stream: Stream, text: &[u8]) -> Vec<u8> {
    let mut frame = text.to_vec();
    from.seal(now, stream, 3, &mut frame).unwrap();
    frame
}

fn opened(to: &mut Session, now: u64, stream: Stream, frame: &[u8]) -> Result<Vec<u8>, Error> {
    let mut frame = frame.to_vec();
    to.open(now, stream, &mut frame).map(|()| frame)
}

#[test]
fn an_hour_with_a_new_key_every_two_minutes() {
    let (mut helper, mut person, mut rng) = trusted();
    let mut late: Vec<Vec<u8>> = Vec::new();
    for second in 1..=3_600 {
        let now = second * 1_000;
        assert_eq!(
            person.tick(now, &mut rng).unwrap(),
            None,
            "only the helper's side starts rounds"
        );
        if let Some(offer) = helper.tick(now, &mut rng).unwrap() {
            assert_eq!(second % 120, 0);
            round(&mut helper, &mut person, &mut rng, now, &offer);
            // Frames from before the switch still open.
            for frame in &late {
                assert_eq!(
                    opened(&mut helper, now, Screen, frame).unwrap(),
                    b"late frame"
                );
            }
        }
        late.clear();
        for stream in FROM_HELPER {
            let frame = sealed(&mut helper, now, stream, b"hello there");
            assert_eq!(frame.len(), b"hello there".len() + OVERHEAD);
            assert_eq!(&frame[..3], b"hel", "the clear bytes stay readable");
            assert_eq!(
                opened(&mut person, now, stream, &frame).unwrap(),
                b"hello there"
            );
        }
        for stream in FROM_PERSON {
            let back = sealed(&mut person, now, stream, b"hi");
            assert_eq!(opened(&mut helper, now, stream, &back).unwrap(), b"hi");
        }
        late.push(sealed(&mut person, now, Screen, b"late frame"));
    }
    assert_eq!(helper.epoch(), 31);
    assert!(
        person.confirmed(),
        "new keys come from the old ones, so the code stays right"
    );
}

#[test]
fn nothing_leaves_before_the_first_round_is_complete() {
    let (mut helper, mut person, mut rng) = pair();
    let refused = |side: &mut Session| {
        for stream in STREAMS {
            assert!(side.seal(0, stream, 0, &mut b"secret".to_vec()).is_err());
        }
        assert_eq!(side.code(), None);
        assert!(!side.confirmed());
    };
    let offer = helper.start(&mut rng).unwrap();
    refused(&mut helper);
    let answer = person.receive(0, &offer, &mut rng).unwrap().send.unwrap();
    refused(&mut person);
    assert_eq!(person.confirm("000000"), Err(Error::NoKey));
    let proof = helper.receive(0, &answer, &mut rng).unwrap().send.unwrap();
    refused(&mut helper);
    person.receive(0, &proof, &mut rng).unwrap();
    // The helper's side has not heard anything yet, so it doesn't know whether it is understood.
    refused(&mut helper);
    let frame = sealed(&mut person, 0, Data, b"here I am");
    assert_eq!(opened(&mut helper, 0, Data, &frame).unwrap(), b"here I am");
    assert_eq!(
        helper.epoch(),
        1,
        "the first frame is as good as the last message"
    );
}

#[test]
fn the_last_message_may_come_after_the_first_frame() {
    let (mut helper, mut person, mut rng) = trusted();
    let now = 2 * MINUTE;
    let offer = helper.tick(now, &mut rng).unwrap().unwrap();
    let answer = person.receive(now, &offer, &mut rng).unwrap().send.unwrap();
    let proof = helper
        .receive(now, &answer, &mut rng)
        .unwrap()
        .send
        .unwrap();
    let done = person.receive(now, &proof, &mut rng).unwrap().send.unwrap();
    let frame = sealed(&mut person, now, Sound, b"new key");
    // The helper's side still sends with the old key, and is still understood.
    let old = sealed(&mut helper, now, Sound, b"old key");
    assert_eq!(opened(&mut person, now, Sound, &old).unwrap(), b"old key");
    assert_eq!(opened(&mut helper, now, Sound, &frame).unwrap(), b"new key");
    assert_eq!(helper.epoch(), 2);
    assert_eq!(
        helper.receive(now, &done, &mut rng),
        Ok(Reply {
            send: None,
            switched: false
        })
    );
}

// The three promises.

#[test]
fn the_screen_and_control_have_one_direction_each() {
    let (mut helper, mut person, _) = trusted();
    let mut frame = b"x".to_vec();
    assert_eq!(
        helper.seal(0, Screen, 0, &mut frame),
        Err(Error::Forbidden),
        "a helper shows nothing"
    );
    assert_eq!(
        person.seal(0, Control, 0, &mut frame),
        Err(Error::Forbidden),
        "a person controls nobody"
    );
    assert_eq!(frame, b"x", "nothing was sealed");
    // Even from a page that somebody has changed, it isn't let in.
    let click = sealed(&mut helper, 0, Control, b"click");
    assert_eq!(
        opened(&mut helper, 0, Control, &click),
        Err(Error::Forbidden)
    );
    let picture = sealed(&mut person, 0, Screen, b"picture");
    assert_eq!(
        opened(&mut person, 0, Screen, &picture),
        Err(Error::Forbidden)
    );
}

#[test]
fn before_the_code_nothing_is_shown_and_nothing_is_obeyed() {
    let (mut helper, mut person, _) = met();
    for stream in [Screen, Sound] {
        let mut frame = b"my bank".to_vec();
        assert_eq!(
            person.seal(0, stream, 0, &mut frame),
            Err(Error::Unconfirmed)
        );
        assert_eq!(frame, b"my bank", "nothing was sealed");
    }
    // The helper has to be heard, to read the digits aloud. Messages go both ways.
    let voice = sealed(&mut helper, 0, Sound, b"one two three");
    assert!(opened(&mut person, 0, Sound, &voice).is_ok());
    let note = sealed(&mut person, 0, Data, b"please repeat");
    assert!(opened(&mut helper, 0, Data, &note).is_ok());

    let early = sealed(&mut helper, 0, Control, b"click");
    let mut frame = early.clone();
    assert_eq!(person.open(0, Control, &mut frame), Err(Error::Unconfirmed));
    assert!(frame.iter().all(|byte| *byte == 0), "not even readable");

    assert_eq!(person.confirm(&helper.code().unwrap()), Ok(true));
    assert!(person.confirmed());
    assert_eq!(
        opened(&mut person, 0, Control, &early),
        Err(Error::Replayed),
        "an early click can't be kept for later"
    );
    let click = sealed(&mut helper, 0, Control, b"click");
    assert_eq!(opened(&mut person, 0, Control, &click).unwrap(), b"click");
    for stream in FROM_PERSON {
        let frame = sealed(&mut person, 0, stream, b"now it's fine");
        assert!(opened(&mut helper, 0, stream, &frame).is_ok());
    }
}

#[test]
fn the_person_has_to_hear_the_code() {
    let (helper, mut person, _) = met();
    let code = helper.code().unwrap();
    assert_eq!((code.len(), code.as_bytes()[3]), (7, b' '));
    assert_eq!(
        person.code(),
        None,
        "a code on the own screen would only be copied"
    );
    assert!(!helper.confirmed(), "the helper's side can't know");

    for (typed, why) in [
        ("", "nothing"),
        ("12345", "too short"),
        ("1234567", "too long"),
        ("12a456", "a letter"),
        ("12a3456", "a letter between six digits"),
        ("123.456", "a point"),
        ("99999999999999999999999999", "far too long"),
        ("+12345", "a sign"),
    ] {
        assert_eq!(person.confirm(typed), Err(Error::Malformed), "{why}");
    }
    // None of these has used up a try.
    let plain = code.replace(' ', "");
    let wide: String = plain
        .chars()
        .map(|digit| char::from_u32(u32::from(digit) - 0x30 + 0xff10).unwrap())
        .collect();
    for typed in [
        plain.clone(),
        format!("  {code}\n"),
        format!("{}-{}", &plain[..3], &plain[3..]),
        wide,
    ] {
        let (helper, mut person, _) = met();
        assert_eq!(helper.code().unwrap(), code);
        assert_eq!(person.confirm(&typed), Ok(true), "{typed}");
    }
    assert_eq!(person.confirm(&code), Ok(true));
    assert_eq!(person.confirm(&code), Err(Error::OutOfOrder), "only once");
}

#[test]
fn the_helper_has_nothing_to_confirm() {
    let (mut helper, _, _) = met();
    let code = helper.code().unwrap();
    assert_eq!(helper.confirm(&code), Err(Error::OutOfOrder));
}

#[test]
fn three_wrong_codes_end_the_session() {
    let (mut helper, mut person, mut rng) = met();
    let code: u32 = helper.code().unwrap().replace(' ', "").parse().unwrap();
    let wrong = format!("{:06}", (code + 1) % 1_000_000);
    for _ in 1..CODE_TRIES {
        assert_eq!(person.confirm(&wrong), Ok(false));
        assert_eq!(
            person.seal(0, Screen, 0, &mut vec![1]),
            Err(Error::Unconfirmed)
        );
    }
    assert_eq!(person.confirm(&wrong), Err(Error::Untrusted));
    assert_eq!(
        person.confirm(&helper.code().unwrap()),
        Err(Error::Untrusted),
        "too late"
    );
    assert!(!person.confirmed());
    for stream in FROM_PERSON {
        assert!(person.seal(0, stream, 0, &mut vec![1]).is_err());
    }
    let click = sealed(&mut helper, 0, Control, b"click");
    assert!(opened(&mut person, 0, Control, &click).is_err());
    assert_eq!(person.seal_signal(b"x", &mut rng), Err(Error::Untrusted));
}

#[test]
fn a_right_code_after_a_wrong_one_is_fine() {
    let (helper, mut person, _) = met();
    let code = helper.code().unwrap();
    let wrong = if code == "123 456" {
        "654321"
    } else {
        "123456"
    };
    assert_eq!(person.confirm(wrong), Ok(false));
    assert_eq!(person.confirm(&code), Ok(true));
}

/// Someone who holds the link sits in between, with one handshake on each side.
#[test]
fn someone_in_between_is_noticed() {
    let mut rng = Fixed(1);
    let mut same = 0;
    for _ in 0..200 {
        let (mut helper, mut person, _) = pair();
        let (mut false_person, mut false_helper) =
            (session(7, Role::Person), session(7, Role::Helper));
        for side in [&mut false_person, &mut false_helper] {
            side.bind(b"offer").unwrap();
            side.bind(b"answer").unwrap();
        }
        let offer = helper.start(&mut rng).unwrap();
        round(&mut helper, &mut false_person, &mut rng, 0, &offer);
        let offer = false_helper.start(&mut rng).unwrap();
        round(&mut false_helper, &mut person, &mut rng, 0, &offer);
        // The helper reads aloud what is on the own screen. The person types that.
        let heard = helper.code().unwrap();
        same += u32::from(person.confirm(&heard) == Ok(true));
    }
    assert_eq!(same, 0, "one in a million would be bad luck");
}

/// Whoever got an answer knows which code the person expects. If a round could be broken off
/// without a price, someone in between would start over until the codes are the same.
#[test]
fn nobody_can_start_over_to_get_another_code() {
    for broken in [
        vec![3, 0, 0, 0, 0],
        [vec![3, 0, 0, 0, 0], vec![0; 31]].concat(),
        [vec![3, 0, 0, 0, 0], vec![0; 32]].concat(),
        [vec![3, 0, 0, 0, 0], vec![0; 64]].concat(),
        [vec![3, 0, 0, 0, 0], vec![0; 65]].concat(),
    ] {
        let (mut thief, mut person, mut rng) = pair();
        let offer = thief.start(&mut rng).unwrap();
        person.receive(0, &offer, &mut rng).unwrap();
        assert_eq!(
            person.receive(0, &broken, &mut rng),
            Err(Error::Untrusted),
            "{} bytes",
            broken.len()
        );
        assert_eq!(
            person.receive(0, &offer, &mut rng),
            Err(Error::Untrusted),
            "no second answer"
        );
    }
}

/// Neither can anything else that the other side may send: whatever comes after the first answer,
/// there is never a second one.
#[test]
fn a_session_never_gives_two_first_answers() {
    let (mut helper, _, mut rng) = pair();
    let good = helper.start(&mut rng).unwrap();
    let mut random = Fixed(9);
    for _ in 0..3_000 {
        let (_, mut person, _) = pair();
        person.receive(0, &good, &mut rng).unwrap().send.unwrap();
        for _ in 0..4 {
            let mut shape = [0; 4];
            random.fill(&mut shape);
            let length = [0, 31, 32, 64, 65, 1600, 1632][usize::from(shape[0]) % 7];
            let message = [
                &[shape[1] % 6, shape[2] % 2, 0, 0, 0],
                vec![shape[3]; length].as_slice(),
            ]
            .concat();
            assert!(person.receive(0, &message, &mut rng).is_err());
            assert!(person.receive(0, &good, &mut rng).is_err());
        }
        assert_eq!(person.epoch(), 0);
    }
}

#[test]
fn one_link_sees_eight_handshakes_at_most() {
    for role in [Role::Helper, Role::Person] {
        let mut invitation = Invitation::new(LinkSecret::from_bytes([7; 32]), role);
        for _ in 0..HANDSHAKES {
            assert!(invitation.session(Timers::default()).is_ok());
        }
        for _ in 0..300 {
            assert_eq!(
                invitation.session(Timers::default()).err(),
                Some(Error::Untrusted)
            );
        }
    }
}

/// The most that someone in between can do: keep one side waiting with its code, and start over with the other one until
/// both codes are the same. Each new code is one more try, except for the very first.
#[test]
fn someone_in_between_has_fifteen_tries() {
    let mut rng = Fixed(5);
    let invite = |role| Invitation::new(LinkSecret::from_bytes([7; 32]), role);
    let (mut helpers, mut persons) = (invite(Role::Helper), invite(Role::Person));
    // The six digits of a handshake between a real one and a false one.
    let mut meet = |mut helper: Session, mut person: Session| {
        for side in [&mut helper, &mut person] {
            side.bind(b"offer").unwrap();
            side.bind(b"answer").unwrap();
        }
        let offer = helper.start(&mut rng).unwrap();
        round(&mut helper, &mut person, &mut rng, 0, &offer);
        helper.code().unwrap()
    };
    let (mut helper_reads, mut person_expects) = (None, None);
    let (mut tries, mut same) = (0, 0);
    loop {
        if let Ok(person) = persons.session(Timers::default()) {
            person_expects = Some(meet(session(7, Role::Helper), person));
        } else if let Ok(helper) = helpers.session(Timers::default()) {
            helper_reads = Some(meet(helper, session(7, Role::Person)));
        } else {
            break;
        }
        if let (Some(reads), Some(expects)) = (&helper_reads, &person_expects) {
            tries += 1;
            same += u32::from(reads == expects);
        } else if let Ok(helper) = helpers.session(Timers::default()) {
            // Without the first code of the other side, there is nothing to compare yet.
            helper_reads = Some(meet(helper, session(7, Role::Person)));
            tries += 1;
        }
    }
    assert_eq!(tries, 2 * u32::from(HANDSHAKES) - 1);
    assert_eq!(same, 0, "fifteen in a million would be bad luck");
}

#[test]
fn two_of_the_same_kind_do_not_get_together() {
    let mut rng = Fixed(1);
    let (mut one, mut two) = (session(7, Role::Person), session(7, Role::Person));
    assert_eq!(one.start(&mut rng), Err(Error::OutOfOrder));
    assert_eq!(two.start(&mut rng), Err(Error::OutOfOrder));
    let letter = one.seal_signal(b"hello", &mut rng).unwrap();
    assert_eq!(two.open_signal(0, &letter), Err(Error::Undecryptable));
    let (mut one, mut two) = (session(7, Role::Helper), session(7, Role::Helper));
    let offer = one.start(&mut rng).unwrap();
    two.start(&mut rng).unwrap();
    assert_eq!(two.receive(0, &offer, &mut rng), Err(Error::OutOfOrder));
}

// The handshake.

#[test]
fn the_code_does_not_change_during_a_session() {
    let (mut helper, mut person, mut rng) = met();
    let code = helper.code().unwrap();
    let offer = helper.tick(2 * MINUTE, &mut rng).unwrap().unwrap();
    round(&mut helper, &mut person, &mut rng, 2 * MINUTE, &offer);
    assert_eq!(helper.code(), Some(code.clone()));
    assert_eq!(person.confirm(&code), Ok(true), "also when it comes late");
}

#[test]
fn another_link_does_not_work() {
    let mut rng = Fixed(1);
    let (mut helper, mut person) = (session(7, Role::Helper), session(8, Role::Person));
    let offer = helper.start(&mut rng).unwrap();
    let hidden = helper.seal_signal(&offer, &mut rng).unwrap();
    assert_eq!(person.open_signal(0, &hidden), Err(Error::Undecryptable));
    // Even if the offer gets through, the key does not match.
    let answer = person.receive(0, &offer, &mut rng).unwrap().send.unwrap();
    assert_eq!(helper.receive(0, &answer, &mut rng), Err(Error::Untrusted));
    assert_eq!(
        helper.start(&mut rng),
        Err(Error::Untrusted),
        "a failed session stays failed"
    );
    assert_eq!(helper.seal_signal(b"x", &mut rng), Err(Error::Untrusted));
}

#[test]
fn other_connection_details_do_not_work() {
    let mut rng = Fixed(1);
    let (mut helper, mut person) = (session(7, Role::Helper), session(7, Role::Person));
    helper.bind(b"offer with my fingerprint").unwrap();
    person
        .bind(b"offer with the fingerprint of someone in between")
        .unwrap();
    let offer = helper.start(&mut rng).unwrap();
    let answer = person.receive(0, &offer, &mut rng).unwrap().send.unwrap();
    assert_eq!(helper.receive(0, &answer, &mut rng), Err(Error::Untrusted));
}

#[test]
fn connection_details_can_only_be_bound_before_the_keys() {
    let (mut helper, mut person, mut rng) = pair();
    let offer = helper.start(&mut rng).unwrap();
    let answer = person.receive(0, &offer, &mut rng).unwrap().send.unwrap();
    assert_eq!(person.bind(b"too late"), Err(Error::OutOfOrder));
    helper.receive(0, &answer, &mut rng).unwrap();
    assert_eq!(helper.bind(b"too late"), Err(Error::OutOfOrder));
    let (mut helper, mut person, _) = met();
    assert_eq!(helper.bind(b"too late"), Err(Error::OutOfOrder));
    assert_eq!(person.bind(b"too late"), Err(Error::OutOfOrder));
}

/// Changes one bit of one message at a time. The two sides must never both go on, and a changed
/// message must never lead to a key.
#[test]
fn a_changed_handshake_never_gives_a_key() {
    let sizes = [5 + 32 + 32 + 1568, 5 + 32 + 1568 + 32, 5 + 32 + 32];
    for (which, size) in sizes.into_iter().enumerate() {
        let edges = [5, 36, 37, 68, 69, 100, size - 33, size - 32, size - 1];
        let places = (0..size)
            .step_by(7)
            .chain(edges.into_iter().filter(|at| *at < size));
        for (at, bit) in places.flat_map(|at| [(at, 1), (at, 0x80)]) {
            let (mut helper, mut person, mut rng) = pair();
            let mut message = helper.start(&mut rng).unwrap();
            for step in 0..3 {
                if step == which {
                    assert_eq!(message.len(), size);
                    message[at] ^= bit;
                }
                let to = if step == 1 { &mut helper } else { &mut person };
                match to.receive(0, &message, &mut rng) {
                    Ok(Reply {
                        send: Some(next),
                        switched,
                    }) => {
                        assert!(!switched, "byte {at} of message {which} was not noticed");
                        message = next;
                    }
                    Ok(reply) => panic!("unexpected {reply:?}"),
                    Err(_) => break,
                }
            }
            assert_eq!((helper.epoch(), person.epoch()), (0, 0));
        }
    }
}

/// X25519 keys that force a known result, and ML-KEM keys that aren't any.
#[test]
fn poisoned_keys_are_refused() {
    let (mut helper, _, mut rng) = pair();
    let offer = helper.start(&mut rng).unwrap();
    let mut one = [0; 32];
    one[0] = 1;
    for point in [[0; 32], one] {
        let (_, mut person, _) = pair();
        let mut poisoned = offer.clone();
        poisoned[37..69].copy_from_slice(&point);
        assert_eq!(
            person.receive(0, &poisoned, &mut rng),
            Err(Error::Untrusted)
        );
        let (mut helper, mut person, _) = pair();
        let offer = helper.start(&mut rng).unwrap();
        let mut answer = person.receive(0, &offer, &mut rng).unwrap().send.unwrap();
        answer[5..37].copy_from_slice(&point);
        assert_eq!(helper.receive(0, &answer, &mut rng), Err(Error::Untrusted));
    }
    let (_, mut person, _) = pair();
    let mut poisoned = offer;
    poisoned[69..72].copy_from_slice(&[0xff; 3]);
    assert_eq!(
        person.receive(0, &poisoned, &mut rng),
        Err(Error::Untrusted),
        "numbers larger than the modulus"
    );
}

#[test]
fn each_side_accepts_only_one_try_per_round() {
    let (mut helper, mut person, mut rng) = pair();
    let mut other = session(7, Role::Helper);
    let (offer, second) = (
        helper.start(&mut rng).unwrap(),
        other.start(&mut rng).unwrap(),
    );
    let answer = person.receive(0, &offer, &mut rng).unwrap().send.unwrap();
    assert_eq!(person.receive(0, &second, &mut rng), Err(Error::OutOfOrder));
    assert_eq!(person.receive(0, &offer, &mut rng), Err(Error::OutOfOrder));
    assert_eq!(helper.start(&mut rng), Err(Error::OutOfOrder));
    assert_eq!(
        person.start(&mut rng),
        Err(Error::OutOfOrder),
        "only the helper's side starts rounds"
    );
    helper.receive(0, &answer, &mut rng).unwrap();
    assert!(helper.receive(0, &answer, &mut rng).is_err());
}

// Frames.

#[test]
fn a_last_message_of_another_round_is_refused() {
    let (mut helper, _, mut rng) = pair();
    for number in [0_u32, 1, 5, u32::MAX] {
        let done = [&[4], number.to_le_bytes().as_slice()].concat();
        let refused = helper.receive(0, &done, &mut rng).map(|_| ());
        assert_eq!(refused, Err(Error::OutOfOrder), "{number}");
    }
}

#[test]
fn changed_repeated_and_misdirected_frames_are_refused() {
    let (mut helper, mut person, _) = trusted();
    let frame = sealed(&mut person, 0, Screen, b"a picture of a cat");
    for at in 0..frame.len() {
        let mut changed = frame.clone();
        changed[at] ^= 1;
        assert!(
            opened(&mut helper, 0, Screen, &changed).is_err(),
            "byte {at} was not noticed"
        );
    }
    for other in [Sound, Data] {
        assert!(
            opened(&mut helper, 0, other, &frame).is_err(),
            "a picture is nothing else"
        );
        let back = sealed(&mut person, 0, other, b"back to the sender");
        assert!(opened(&mut person, 0, other, &back).is_err());
    }
    let note = sealed(&mut helper, 0, Data, b"click");
    assert!(
        opened(&mut person, 0, Control, &note).is_err(),
        "a message is never a click"
    );
    let mut other_split = frame.clone();
    other_split[frame.len() - 6] = 4;
    assert!(
        opened(&mut helper, 0, Screen, &other_split).is_err(),
        "other clear bytes"
    );
    assert!(opened(&mut helper, 0, Screen, &frame).is_ok());
    assert_eq!(opened(&mut helper, 0, Screen, &frame), Err(Error::Replayed));
    for short in 0..OVERHEAD {
        assert_eq!(
            opened(&mut helper, 0, Screen, &vec![1; short]),
            Err(Error::Malformed)
        );
    }
}

#[test]
fn an_empty_frame_is_a_frame_too() {
    let (mut helper, mut person, _) = trusted();
    let frame = sealed(&mut helper, 0, Data, b"");
    assert_eq!(frame.len(), OVERHEAD);
    assert_eq!(opened(&mut person, 0, Data, &frame).unwrap(), b"");
}

#[test]
fn frames_may_arrive_in_any_order() {
    let (mut helper, mut person, _) = trusted();
    let frames: Vec<_> = (0..500_u32)
        .map(|n| sealed(&mut helper, 0, Control, &n.to_le_bytes()))
        .collect();
    for (n, frame) in frames.iter().enumerate().rev() {
        let n = u32::try_from(n).unwrap();
        assert_eq!(
            opened(&mut person, 0, Control, frame).unwrap(),
            n.to_le_bytes()
        );
    }
}

#[test]
fn sending_stops_without_a_new_key_and_comes_back_with_one() {
    let (mut helper, mut person, mut rng) = trusted();
    // The round starts on time, but the answer never comes back.
    let offer = helper.tick(2 * MINUTE, &mut rng).unwrap().unwrap();
    let last = sealed(&mut helper, 3 * MINUTE - 1, Control, b"last");
    for (side, streams) in [(&mut helper, FROM_HELPER), (&mut person, FROM_PERSON)] {
        for stream in streams {
            assert_eq!(
                side.seal(3 * MINUTE, stream, 0, &mut vec![1]),
                Err(Error::NoKey)
            );
        }
    }
    let after = 3 * MINUTE + 10_000;
    assert!(opened(&mut person, after - 1, Control, &last).is_ok());
    assert_eq!(
        opened(&mut person, after, Control, &last),
        Err(Error::NoKey)
    );
    // An hour later the network is back, and the same round goes on.
    round(&mut helper, &mut person, &mut rng, 63 * MINUTE, &offer);
    let frame = sealed(&mut person, 63 * MINUTE, Screen, b"back again");
    assert_eq!(
        opened(&mut helper, 63 * MINUTE, Screen, &frame).unwrap(),
        b"back again"
    );
}

#[test]
fn the_old_key_is_gone_after_ten_seconds() {
    for tick in [false, true] {
        let (mut helper, mut person, mut rng) = trusted();
        let now = 2 * MINUTE;
        let old = [1, 2].map(|n| sealed(&mut helper, now, Control, &[n; 8]));
        let offer = helper.tick(now, &mut rng).unwrap().unwrap();
        round(&mut helper, &mut person, &mut rng, now, &offer);
        if tick {
            person.tick(now + 1_000, &mut rng).unwrap();
        }
        assert!(opened(&mut person, now + 9_999, Control, &old[0]).is_ok());
        if tick {
            person.tick(now + 10_000, &mut rng).unwrap();
        }
        assert_eq!(
            opened(&mut person, now + 10_000, Control, &old[1]),
            Err(Error::NoKey)
        );
    }
}

#[test]
fn after_the_first_round_the_link_is_no_longer_enough() {
    let (mut helper, mut person, mut rng) = pair();
    let mut thief = session(7, Role::Helper);
    let signal = |from: &mut Session, to: &mut Session, message: &[u8], rng: &mut Fixed| {
        let hidden = from.seal_signal(message, rng).unwrap();
        assert!(
            !hidden
                .windows(8)
                .any(|part| message.windows(8).any(|text| text == part))
        );
        to.open_signal(0, &hidden).unwrap()
    };
    let offer = helper.start(&mut rng).unwrap();
    let offer = signal(&mut helper, &mut person, &offer, &mut rng);
    let answer = person.receive(0, &offer, &mut rng).unwrap().send.unwrap();
    let answer = signal(&mut person, &mut helper, &answer, &mut rng);
    let proof = helper.receive(0, &answer, &mut rng).unwrap().send.unwrap();
    // Messages under way during the switch still open.
    let route = helper.seal_signal(b"another route", &mut rng).unwrap();
    let proof = signal(&mut helper, &mut person, &proof, &mut rng);
    let done = person.receive(0, &proof, &mut rng).unwrap().send.unwrap();
    assert_eq!(
        person.open_signal(0, &route),
        Err(Error::Replayed),
        "older than the last message"
    );
    let route = helper.seal_signal(b"another route", &mut rng).unwrap();
    assert_eq!(person.open_signal(0, &route).unwrap(), b"another route");
    let done = signal(&mut person, &mut helper, &done, &mut rng);
    assert_eq!(
        helper.epoch(),
        1,
        "the first message with the keys of the session makes the helper's side switch"
    );
    helper.receive(0, &done, &mut rng).unwrap();
    signal(
        &mut helper,
        &mut person,
        b"and from now on only us",
        &mut rng,
    );
    let hello = thief.seal_signal(b"let me in", &mut rng).unwrap();
    assert_eq!(person.open_signal(0, &hello), Err(Error::Undecryptable));
    // The server can't repeat a message either.
    let again = helper.seal_signal(b"restart", &mut rng).unwrap();
    assert!(person.open_signal(0, &again).is_ok());
    assert_eq!(person.open_signal(0, &again), Err(Error::Replayed));
}

#[test]
fn letters_have_a_smallest_size() {
    let (mut helper, mut person, mut rng) = pair();
    let empty = helper.seal_signal(b"", &mut rng).unwrap();
    assert_eq!(empty.len(), 24 + 4 + 16);
    for short in 0..empty.len() {
        assert_eq!(
            person.open_signal(0, &empty[..short]),
            Err(Error::Malformed),
            "{short} bytes"
        );
    }
    assert_eq!(person.open_signal(0, &empty).unwrap(), b"");
}

#[test]
fn links_survive_copying_and_notice_mistakes() {
    use LinkError::{Damaged, Newer};
    let link = LinkSecret::generate(&mut Fixed(3));
    let text = link.to_fragment();
    assert_eq!(text.len(), 47);
    assert!(
        text.bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
    );
    let copy = LinkSecret::from_fragment(&format!(" {text}\n")).unwrap();
    assert_eq!(copy.as_bytes(), link.as_bytes());
    assert_eq!(copy.room_id(), link.room_id());
    assert_eq!(link.room_id().len(), 32);
    let hidden = &text[2..10];
    assert!(!format!("{link:?}").contains(hidden), "never printed");
    let invitation = Invitation::new(copy, Role::Helper);
    assert!(!format!("{invitation:?}").contains(hidden), "never printed");
    let noticed = Cell::new(0);
    for at in 0..text.len() {
        for letter in ['A', 'b', '7', '_'] {
            let mut wrong: Vec<char> = text.chars().collect();
            if wrong[at] != letter {
                wrong[at] = letter;
                let result = LinkSecret::from_fragment(&wrong.iter().collect::<String>());
                noticed.set(noticed.get() + usize::from(result.is_err()));
            }
        }
    }
    // Two check bytes miss one mistake in 65,536.
    assert!(noticed.get() >= text.len() * 3);
    for damaged in [
        "",
        "A",
        &text[..46],
        &text[1..],
        "%%%",
        &format!("{text}AAAA"),
    ] {
        assert!(
            matches!(LinkSecret::from_fragment(damaged), Err(Damaged | Newer)),
            "{damaged}"
        );
    }
    assert!(matches!(
        LinkSecret::from_fragment(&format!("Ag{}", &text[2..])),
        Err(Newer)
    ));
}

#[test]
fn a_link_without_a_version_is_damaged() {
    use base64ct::{Base64UrlUnpadded, Encoding};
    let text = LinkSecret::from_bytes([5; 32]).to_fragment();
    let mut raw = Base64UrlUnpadded::decode_vec(&text).unwrap();
    raw[0] = 0;
    let old = Base64UrlUnpadded::encode_string(&raw);
    assert!(matches!(
        LinkSecret::from_fragment(&old),
        Err(LinkError::Damaged)
    ));
}

#[test]
fn what_is_printed_tells_no_secrets_and_makes_sense() {
    let link = LinkSecret::from_bytes([5; 32]);
    assert_eq!(format!("{link:?}"), "LinkSecret(hidden)");
    let invitation = Invitation::new(link, Role::Person);
    assert_eq!(format!("{invitation:?}"), "Invitation(Person, 8 left)");
    let (helper, _, _) = met();
    assert_eq!(format!("{helper:?}"), "Session(Helper, epoch 1)");
    assert_eq!(
        LinkError::Damaged.to_string(),
        "this link is damaged or incomplete"
    );
    assert_eq!(
        Error::Unconfirmed.to_string(),
        "the code has not been typed yet"
    );
}

/// tailzap has the same shape of links. A link of one must be nothing in the other.
#[test]
fn a_link_of_tailzap_is_not_a_link_of_ours() {
    let tailzap = "AfDx8vP09fb3-Pn6-_z9_v_g4eLj5OXm5-jp6uvs7e7vxFo";
    assert!(LinkSecret::from_fragment(tailzap).is_err());
}

proptest! {
    /// Whatever arrives, nothing crashes and nothing gets accepted.
    #[test]
    fn noise_is_refused(noise in proptest::collection::vec(any::<u8>(), 0..2_000)) {
        let (mut helper, mut person, mut rng) = trusted();
        for side in [&mut helper, &mut person] {
            for stream in STREAMS {
                prop_assert!(side.open(0, stream, &mut noise.clone()).is_err());
            }
            prop_assert!(side.receive(0, &noise, &mut rng).is_err());
            prop_assert!(side.open_signal(0, &noise).is_err());
        }
        let (mut helper, mut person, _) = pair();
        helper.start(&mut rng).unwrap();
        prop_assert!(helper.receive(0, &noise, &mut rng).is_err());
        prop_assert!(person.receive(0, &noise, &mut rng).is_err());
    }

    /// Any frame with any number of clear bytes comes out as it went in.
    #[test]
    fn any_frame_survives(frame in proptest::collection::vec(any::<u8>(), 0..5_000), clear: u8) {
        let (mut helper, mut person, _) = trusted();
        let mut copy = frame.clone();
        person.seal(0, Screen, clear, &mut copy).unwrap();
        prop_assert_eq!(copy.len(), frame.len() + OVERHEAD);
        helper.open(0, Screen, &mut copy).unwrap();
        prop_assert_eq!(copy, frame);
    }

    /// Whatever people type, only the right six digits open the door.
    #[test]
    fn only_the_right_digits_count(typed in "\\PC{0,12}|[0-9 -]{4,9}") {
        let (helper, mut person, _) = met();
        let digits: String = typed.chars().filter(char::is_ascii_digit).collect();
        let right = helper.code().unwrap().replace(' ', "") == digits;
        prop_assert!(right || person.confirm(&typed) != Ok(true));
        prop_assert!(right || !person.confirmed());
    }
}
