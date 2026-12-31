// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

//! A whole session between two ciphers, with a room in between that only sees what a room sees.

use bv_cipher::{Checked, Cipher, Order, Refusal, Report};
use bv_crypto::{Invitation, LinkSecret, Role, Stream, SystemEntropy, Timers};

const HELPER: usize = 0;
const PERSON: usize = 1;
const OFFER: &str = "v=0\r\na=fingerprint:sha-256 AA\r\nm=video 9 UDP/TLS/RTP/SAVPF 98 96\r\n";
const ANSWER: &str = "v=0\r\na=fingerprint:sha-256 BB\r\nm=video 9 UDP/TLS/RTP/SAVPF 98 96\r\n\
                      a=rtpmap:96 VP8/90000\r\na=rtpmap:98 VP9/90000\r\n";

fn rng() -> SystemEntropy {
    SystemEntropy
}

fn details(text: &str) -> Order {
    Order::Details {
        number: 0,
        text: text.to_owned(),
    }
}

/// The helper's cipher with a new link, and the link.
fn invite() -> (Cipher, String) {
    let mut cipher = Cipher::default();
    let reports = cipher.handle(0, Order::Invite, &mut rng());
    let [
        Report::Link {
            helper: true,
            fragment,
            room,
        },
    ] = &reports[..]
    else {
        panic!("{reports:?}")
    };
    assert_eq!((fragment.len(), room.len()), (47, 32));
    (cipher, fragment.clone())
}

fn open(fragment: &str, helper: bool) -> Cipher {
    let mut cipher = Cipher::default();
    let fragment = fragment.to_owned();
    let reports = cipher.handle(0, Order::Open { helper, fragment }, &mut rng());
    assert!(
        matches!(&reports[..], [Report::Link { helper: side, .. }] if *side == helper),
        "{reports:?}"
    );
    cipher
}

/// Two browsers and the network between them.
struct Pair {
    sides: [Cipher; 2],
    /// What each page has learned, without the messages for the room and the channel.
    news: [Vec<Report>; 2],
    /// Everything that the room has seen.
    room: Vec<Vec<u8>>,
}

impl Pair {
    fn new() -> Self {
        let (helper, link) = invite();
        let mut pair = Self {
            sides: [helper, open(&link, false)],
            news: [Vec::new(), Vec::new()],
            room: Vec::new(),
        };
        for side in &mut pair.sides {
            assert_eq!(side.handle(0, Order::Begin, &mut rng()), []);
        }
        pair
    }

    fn connected() -> Self {
        let mut pair = Self::new();
        pair.order(0, HELPER, details(OFFER));
        pair
    }

    fn code(&self) -> String {
        let code = self.news[HELPER].iter().find_map(|report| match report {
            Report::NewKey { number: 1, code } => Some(code.clone()),
            _ => None,
        });
        code.expect("the helper has a code")
    }

    /// The person types what the helper reads aloud.
    fn trusted() -> Self {
        let mut pair = Self::connected();
        let code = pair.code();
        pair.news[PERSON].clear();
        pair.order(0, PERSON, Order::Typed(code));
        assert_eq!(pair.news[PERSON], [Report::Checked(Checked::Right)]);
        pair
    }

    /// Gives an order to one side and carries all messages until both sides are quiet.
    fn order(&mut self, now: u64, side: usize, order: Order) {
        let reports = self.sides[side].handle(now, order, &mut rng());
        self.carry(now, side, reports);
    }

    fn carry(&mut self, now: u64, from: usize, reports: Vec<Report>) {
        for report in reports {
            match report {
                Report::ToRoom(message) => {
                    self.room.push(message.clone());
                    self.order(now, 1 - from, Order::FromRoom(message));
                }
                Report::ToChannel(message) => {
                    self.order(now, 1 - from, Order::FromChannel(message));
                }
                Report::Details { .. } if from == PERSON && self.news[PERSON].is_empty() => {
                    self.news[PERSON].push(report);
                    self.order(now, PERSON, details(ANSWER));
                }
                other => self.news[from].push(other),
            }
        }
    }

    fn tick(&mut self, now: u64) {
        for side in [HELPER, PERSON] {
            let reports = self.sides[side].tick(now, &mut rng());
            self.carry(now, side, reports);
        }
    }

    /// Sends a frame and returns what arrives.
    fn frame(&mut self, now: u64, from: usize, stream: Stream, text: &[u8]) -> Option<Vec<u8>> {
        let mut frame = text.to_vec();
        if !self.sides[from].seal(now, stream, false, &mut frame) {
            return None;
        }
        assert!(text.is_empty() || !frame.windows(text.len()).any(|part| part == text));
        let (good, reports) = self.sides[1 - from].open(now, stream, &mut frame, &mut rng());
        self.carry(now, 1 - from, reports);
        good.then_some(frame)
    }
}

#[test]
fn a_session_from_the_first_letter_to_the_third_key() {
    let mut pair = Pair::connected();
    let code = pair.code();
    assert_eq!((code.len(), code.as_bytes()[3]), (7, b' '));
    assert_eq!(
        pair.news[HELPER],
        [
            details_of(0, ANSWER),
            Report::NewKey {
                number: 1,
                code: code.clone()
            }
        ]
    );
    let no_code = Report::NewKey {
        number: 1,
        code: String::new(),
    };
    assert_eq!(
        pair.news[PERSON],
        [details_of(0, OFFER), no_code],
        "the person's page never learns the code"
    );
    assert_eq!(pair.room.len(), 5, "offer, answer, proof, done, settled");

    // Before the code, the screen and the person's sound stay where they are.
    assert_eq!(pair.frame(0, PERSON, Stream::Screen, b"frame"), None);
    assert_eq!(pair.frame(0, PERSON, Stream::Sound, b"frame"), None);
    assert!(pair.frame(0, HELPER, Stream::Sound, b"four two").is_some());

    pair.news = [Vec::new(), Vec::new()];
    pair.order(0, PERSON, Order::Typed(code));
    assert_eq!(pair.news[PERSON], [Report::Checked(Checked::Right)]);
    pair.order(1_000, HELPER, Order::Address("candidate".to_owned()));
    pair.order(1_000, PERSON, Order::Reroute);
    pair.order(1_000, PERSON, Order::Say(b"hello".to_vec()));
    assert_eq!(
        pair.news[HELPER],
        [Report::Reroute, Report::Said(b"hello".to_vec())]
    );
    assert_eq!(
        pair.news[PERSON][1..],
        [Report::Address("candidate".to_owned())]
    );
    for secret in ["fingerprint", "candidate", "hello"] {
        let seen = |m: &Vec<u8>| {
            m.windows(secret.len())
                .any(|part| part == secret.as_bytes())
        };
        assert!(!pair.room.iter().any(seen), "the room can read {secret:?}");
    }

    for second in 2..=250 {
        let now = second * 1_000;
        pair.tick(now);
        for (from, stream) in [
            (PERSON, Stream::Screen),
            (PERSON, Stream::Sound),
            (HELPER, Stream::Sound),
        ] {
            assert_eq!(pair.frame(now, from, stream, b"frame").unwrap(), b"frame");
        }
        assert_eq!(pair.frame(now, HELPER, Stream::Screen, b"frame"), None);
    }
    for news in &pair.news {
        let keys = news.iter().filter_map(|report| match report {
            Report::NewKey { number, .. } => Some(*number),
            _ => None,
        });
        assert_eq!(keys.collect::<Vec<_>>(), [2, 3]);
    }
    assert_eq!(pair.room.len(), 7, "later key rounds don't touch the room");
}

fn details_of(number: u32, text: &str) -> Report {
    Report::Details {
        number,
        text: text.to_owned(),
    }
}

#[test]
fn control_goes_one_way_and_only_after_the_code() {
    let click = || Order::Control(vec![2, 0, 1]);
    let mut pair = Pair::connected();
    let code = pair.code();
    pair.news = [Vec::new(), Vec::new()];
    pair.order(0, HELPER, click());
    assert_eq!(pair.news, [Vec::new(), Vec::new()], "before the code");
    pair.order(0, PERSON, Order::Typed(code));
    pair.news = [Vec::new(), Vec::new()];
    pair.order(0, HELPER, click());
    assert_eq!(pair.news[PERSON], [Report::Control(vec![2, 0, 1])]);
    pair.order(0, PERSON, click());
    assert!(
        pair.news[HELPER].is_empty(),
        "the person can't control the helper"
    );

    pair.news = [Vec::new(), Vec::new()];
    pair.order(0, PERSON, Order::Hide(true));
    pair.order(0, HELPER, click());
    assert!(
        pair.news[PERSON].is_empty(),
        "nobody clicks on a hidden screen"
    );
    pair.order(0, PERSON, Order::Hide(false));
    pair.order(0, HELPER, click());
    assert_eq!(pair.news[PERSON], [Report::Control(vec![2, 0, 1])]);
}

#[test]
fn a_hidden_screen_stays_hidden() {
    let mut pair = Pair::trusted();
    assert!(pair.frame(0, PERSON, Stream::Screen, b"frame").is_some());
    pair.order(1_000, PERSON, Order::Hide(true));
    for second in 1..=130 {
        let now = second * 1_000;
        pair.tick(now);
        assert_eq!(pair.frame(now, PERSON, Stream::Screen, b"bank"), None);
        // They can go on talking, and the keys go on changing.
        assert!(pair.frame(now, PERSON, Stream::Sound, b"wait").is_some());
        assert!(pair.frame(now, HELPER, Stream::Sound, b"okay").is_some());
    }
    pair.order(131_000, PERSON, Order::Hide(false));
    let frame = pair.frame(131_000, PERSON, Stream::Screen, b"frame");
    assert_eq!(frame.unwrap(), b"frame");
}

#[test]
fn wrong_codes() {
    let mut pair = Pair::connected();
    let code = pair.code();
    let wrong = if code == "000 000" {
        "000 001"
    } else {
        "000 000"
    };
    let mut typed = |text: &str| {
        let order = Order::Typed(text.to_owned());
        pair.sides[PERSON].handle(0, order, &mut rng())
    };
    assert_eq!(typed("12345"), [Report::Checked(Checked::NotSix)]);
    assert_eq!(typed(wrong), [Report::Checked(Checked::Wrong)]);
    assert_eq!(typed(""), [Report::Checked(Checked::NotSix)]);
    assert_eq!(typed(wrong), [Report::Checked(Checked::Wrong)]);
    assert_eq!(typed(wrong), [Report::Refused(Refusal::Code)]);
    assert_eq!(typed(&code), [], "too late");
    assert_eq!(pair.frame(0, PERSON, Stream::Screen, b"frame"), None);
    assert_eq!(pair.sides[PERSON].handle(0, Order::Begin, &mut rng()), []);
    // Before there is a key, there is nothing to type.
    let mut early = Pair::new();
    let order = Order::Typed(code);
    assert_eq!(early.sides[PERSON].handle(0, order.clone(), &mut rng()), []);
    // And the helper has nothing to type at all.
    let mut pair = Pair::connected();
    assert_eq!(pair.sides[HELPER].handle(0, order, &mut rng()), []);
}

#[test]
fn a_link_sees_eight_handshakes() {
    let (mut cipher, _) = invite();
    for _ in 0..8 {
        assert_eq!(cipher.handle(0, Order::Begin, &mut rng()), []);
    }
    let last = cipher.handle(0, Order::Begin, &mut rng());
    assert_eq!(last, [Report::Refused(Refusal::Link)]);
    assert_eq!(cipher.handle(0, Order::Begin, &mut rng()), []);
    assert_eq!(cipher.handle(0, details(OFFER), &mut rng()), []);
}

#[test]
fn links_that_are_no_links() {
    let (_, link) = invite();
    let said = |fragment: String| {
        let mut cipher = Cipher::default();
        let helper = false;
        let reports = cipher.handle(0, Order::Open { helper, fragment }, &mut rng());
        assert_eq!(cipher.handle(0, Order::Begin, &mut rng()), []);
        reports
    };
    for damaged in ["", "x", &link[..46]] {
        let report = Report::BadLink { newer: false };
        assert_eq!(said(damaged.to_owned()), [report], "{damaged}");
    }
    assert_eq!(
        said(format!("B{}", &link[1..])),
        [Report::BadLink { newer: true }]
    );
}

#[test]
fn whoever_made_the_link_can_load_the_page_again() {
    let (_, link) = invite();
    let mut pair = Pair::new();
    pair.sides = [open(&link, true), open(&link, false)];
    for side in [HELPER, PERSON] {
        pair.order(0, side, Order::Begin);
    }
    pair.order(0, HELPER, details(OFFER));
    assert_eq!(pair.code().len(), 7);
}

#[test]
fn two_with_the_same_role_get_nowhere() {
    let (_, link) = invite();
    for helper in [true, false] {
        let mut pair = Pair::new();
        pair.sides = [open(&link, helper), open(&link, helper)];
        for side in [HELPER, PERSON] {
            pair.order(0, side, Order::Begin);
        }
        pair.order(0, HELPER, details(OFFER));
        pair.order(0, PERSON, details(OFFER));
        assert_eq!(pair.news, [Vec::new(), Vec::new()]);
    }
}

#[test]
fn a_new_way_in_the_middle_of_a_session() {
    let mut pair = Pair::trusted();
    pair.news = [Vec::new(), Vec::new()];
    pair.order(5_000, HELPER, details("new offer"));
    // The person's page answers, as it did the first time.
    assert_eq!(pair.news[PERSON], [details_of(0, "new offer")]);
    assert_eq!(pair.news[HELPER], [details_of(0, ANSWER)]);
    let frame = pair.frame(5_000, PERSON, Stream::Screen, b"still the same key");
    assert_eq!(frame.unwrap(), b"still the same key");
}

#[test]
fn no_frame_without_a_key() {
    let mut pair = Pair::new();
    assert_eq!(pair.frame(0, HELPER, Stream::Sound, b"frame"), None);
    pair.order(0, HELPER, Order::Say(b"too early".to_vec()));
    assert!(pair.room.is_empty() && pair.news[PERSON].is_empty());
    let mut pair = Pair::trusted();
    pair.order(0, HELPER, Order::End);
    assert_eq!(pair.frame(0, HELPER, Stream::Sound, b"frame"), None);
    let arrived = pair.frame(0, PERSON, Stream::Screen, b"frame");
    assert!(
        arrived.is_none(),
        "the helper's side has forgotten the keys"
    );
}

#[test]
fn another_link_gets_nowhere() {
    let mut pair = Pair::new();
    pair.sides[PERSON] = open(&invite().1, false);
    pair.order(0, PERSON, Order::Begin);
    pair.order(0, HELPER, details(OFFER));
    assert_eq!(pair.room.len(), 1);
    assert_eq!(pair.news, [Vec::new(), Vec::new()]);
}

/// A room that holds no link can only drop, repeat, delay or damage letters.
#[test]
fn a_hostile_room_can_stop_a_session_but_not_join_it() {
    for damaged in 0..4 {
        let mut pair = Pair::new();
        let first = pair.sides[HELPER].handle(0, details(OFFER), &mut rng());
        let mut queue = vec![(HELPER, first)];
        let (mut count, mut keys) = (0, 0);
        while let Some((from, reports)) = queue.pop() {
            for report in reports {
                match report {
                    Report::ToRoom(mut message) => {
                        if count == damaged {
                            let middle = message.len() / 2;
                            message[middle] ^= 1;
                        }
                        count += 1;
                        for _ in 0..2 {
                            let to = 1 - from;
                            let order = Order::FromRoom(message.clone());
                            queue.push((to, pair.sides[to].handle(0, order, &mut rng())));
                        }
                    }
                    Report::Details { .. } if from == PERSON => {
                        let answer = pair.sides[PERSON].handle(0, details(ANSWER), &mut rng());
                        queue.push((PERSON, answer));
                    }
                    Report::NewKey { .. } => keys += 1,
                    _ => {}
                }
            }
        }
        assert_eq!(count, damaged + 1, "it stops at the damaged letter");
        assert_eq!(
            keys,
            usize::from(damaged == 3),
            "only the last one is after a key"
        );
    }
}

/// Someone who holds the link sits in between and shows each side other connection details.
#[test]
fn a_different_offer_ends_the_session() {
    let (mut helper, link) = invite();
    let mut person = open(&link, false);
    let mut between = [Role::Person, Role::Helper].map(|role| {
        let secret = LinkSecret::from_fragment(&link).unwrap();
        let session = Invitation::new(secret, role).session(Timers::default());
        session.unwrap()
    });
    helper.handle(0, Order::Begin, &mut rng());
    person.handle(0, Order::Begin, &mut rng());
    let sent = helper.handle(0, details(OFFER), &mut rng());
    let [Report::ToRoom(sealed)] = &sent[..] else {
        panic!("{sent:?}")
    };
    let mut letter = between[0].open_signal(0, sealed).unwrap();
    let at = letter.windows(2).position(|part| part == b"AA").unwrap();
    letter[at..at + 2].copy_from_slice(b"XX");
    let changed = between[1].seal_signal(&letter, &mut rng()).unwrap();
    let seen = person.handle(0, Order::FromRoom(changed), &mut rng());
    assert!(matches!(&seen[..], [Report::Details { text, .. }] if text.contains("XX")));
    let answer = person.handle(0, details(ANSWER), &mut rng());
    let [Report::ToRoom(answer)] = &answer[..] else {
        panic!("{answer:?}")
    };
    let end = helper.handle(0, Order::FromRoom(answer.clone()), &mut rng());
    assert_eq!(end, [Report::Refused(Refusal::Keys)]);
}

/// Only VP8 needs a few readable bytes, and only in the picture.
#[test]
fn readable_bytes_of_a_picture() {
    for (answer, clear) in [
        (ANSWER.replace("98 96", "96 98"), [10, 3]),
        (ANSWER.to_owned(), [0, 0]),
    ] {
        let mut pair = Pair::new();
        let offer = pair.sides[HELPER].handle(0, details(OFFER), &mut rng());
        pair.news[PERSON].push(Report::Ready); // So that the pair doesn't answer by itself.
        pair.carry(0, HELPER, offer);
        pair.order(0, PERSON, details(&answer));
        let code = pair.code();
        pair.order(0, PERSON, Order::Typed(code));
        for (key_frame, clear) in [(true, clear[0]), (false, clear[1])] {
            let text: Vec<u8> = (0..64).collect();
            let mut frame = text.clone();
            assert!(pair.sides[PERSON].seal(0, Stream::Screen, key_frame, &mut frame));
            let same = frame.iter().zip(&text).take_while(|(a, b)| a == b).count();
            // One time in 256, the first sealed byte is the same by chance.
            assert!((clear..=clear + 2).contains(&same), "{same} {clear}");
        }
        let mut sound = vec![7; 64];
        assert!(pair.sides[PERSON].seal(0, Stream::Sound, true, &mut sound));
        assert_ne!(sound[..8], [7; 8]);
    }
}
