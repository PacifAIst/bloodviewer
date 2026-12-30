<!-- Copyright (C) 2026 Manuel Herrador Muñoz
     SPDX-License-Identifier: AGPL-3.0-only -->

# The BloodViewer protocol, version 1

This is every byte that BloodViewer adds on top of WebRTC. `crates/bv-crypto` implements it, and
`vectors/check.py` recomputes a recorded session from this text alone, with other libraries.

It comes from [tailzap](https://github.com/PacifAIst/tailzap), by the same author. Section 10 lists what is
different. **Nobody outside the project has reviewed it.**

## 1. Words and notation

- The **helper** has made the link and sees the screen. The **person** has opened it and shows the screen.
  Who comes first doesn't matter.
- `x ‖ y` puts two byte strings one after the other. All numbers are little-endian.
- Every label starts with `bloodviewer v1 `, with a space at the end. The text below leaves that out: the
  label `room` is really `bloodviewer v1 room`.
- `H(label, p1, p2, …)` is SHA-512 over the label and all parts, each with its length (8 bytes) in front.
- `Expand(key, label, context, n)` is HKDF-Expand with SHA-512. Its info is `label ‖ 00 ‖ context`, and its
  output has `n` bytes.
- `Derive(salt, key, label, context, n)` is HKDF-Extract with that salt, then `Expand`.
- Directions are the texts `h2p` (helper to person) and `p2h`.

## 2. The link

```
https://bloodviewer.pages.dev/#<fragment>
fragment = base64url( 01 ‖ S ‖ check )            47 characters, no padding
S        = 32 random bytes
check    = first 2 bytes of H("link check", 01, S)
```

Browsers never send the part after `#` to a server. The page moves it out of the address bar at once.

```
room   = Derive("link", S, "room", "", 16)
root_0 = Derive("link", S, "root 0", "", 64)
```

`room`, as 32 hexadecimal digits, is the only value made from S that the server sees. The salt `link` is the
whole label, `bloodviewer v1 link`.

## 3. Letters through the server

Each letter is sealed with XChaCha20-Poly1305 and a random nonce:

```
letter = nonce 24 ‖ Seal(key, nonce, count 4 ‖ text)
```

`count` starts at 1 and goes up. The receiver refuses a count that isn't higher than the last one, so the
server can't repeat a letter.

| When | Key of one direction |
|---|---|
| Until the first key round is complete | `Derive("link", S, "signal", direction, 32)` |
| After that | `Expand(root_1, "session signal", direction, 32)` |

As soon as a side has read one letter with the second key, it refuses all letters with the first one. From
then on the link is worth nothing: only the two browsers in the session can write letters.

A letter says one of these. Parts are written as `[length 4][bytes]`.

| First byte | Parts | Meaning |
|---|---|---|
| 1 | number 4, SDP, key message | Connection details. The key message is OFFER or ANSWER, and empty after the first round |
| 2 | ICE candidate as JSON | One more address |
| 3 | key message | PROOF or DONE of the first round |
| 4 | | The person's side has lost the connection and asks for new details |
| 5 | | The helper's first letter with the second key |

The helper's side always makes the offer. `number` counts its offers, and an answer carries the number of its offer.
A new offer in the middle of a session changes the way, not the keys.

### The channel

After the first round, short messages go through one WebRTC data channel, `bloodviewer`, with the number 0. The first
byte is 0 for a key message (stream `round`) and 1 for a message in the stream `data`. So far they
are single bytes, all from the person: 1 for "the code was right", 2 for "my screen is hidden for a while", and 3 for
"it is back".

## 4. Key rounds

Round 0 gives the first key and travels in letters. Every later round replaces the key and travels through
the session's own data channel. `n` is the number of the current key, 0 before the first.

```
helper -> person  OFFER   01 ‖ n 4 ‖ commit 32 ‖ X25519 key 32 ‖ ML-KEM-1024 key 1568
person -> helper  ANSWER  02 ‖ n 4 ‖ X25519 key 32 ‖ ML-KEM-1024 ciphertext 1568 ‖ proof 32
helper -> person  PROOF   03 ‖ n 4 ‖ nonce 32 ‖ proof 32          the person's side now uses key n+1
person -> helper  DONE    04 ‖ n 4                                the helper's side now uses key n+1
```

`nonce` is 32 random bytes and `commit` the first 32 bytes of `H("commit", nonce)`. Both sides make new X25519
and ML-KEM keys for every round.

The transcript `T` ties everything together. It starts before round 0:

```
T   = H("start")
T   = H("bind", T, SDP of the helper)
T   = H("bind", T, SDP of the person)
```

In every round:

```
T             = H("round", T, n, OFFER without its first 5 bytes, both public values of ANSWER)
root_n+1      = Derive(root_n, ML-KEM secret ‖ X25519 secret, "root", T, 64)
proof(person) = Expand(root_n+1, "proof person", T, 32)
proof(helper) = Expand(root_n+1, "proof helper", T ‖ nonce, 32)
```

- An attacker has to break both X25519 and ML-KEM-1024 in round 0, and also know the link.
- Each root depends on the one before, so whoever misses one round can't come back in a later one.
- The SDP texts contain the fingerprints of the WebRTC connection. If someone in between replaces them, the
  proofs don't match.
- X25519 with ML-KEM-1024 is not one of the standard pairs. That is why every public value goes into `T`.

**Rules**

- Only the helper's side starts rounds. The person's side uses key n+1 only after a valid PROOF. The helper's
  side uses it as soon as anything sealed with it arrives, which is DONE or a frame.
- **There is one try.** Each side accepts one OFFER or ANSWER per round, and a second one is refused. After
  its ANSWER, the person's side accepts exactly one PROOF. If that isn't valid, *whatever is wrong with it, also
  its length*, all keys are erased and the session ends. Section 7 says why.
- If the helper's side finds a wrong proof, the same happens there. There is never a second try with less
  security.
- One link sees 8 handshakes at most. Then only a new link helps.
- An X25519 result of zero and an invalid ML-KEM key end the session.
- A round starts when the key is 120 s old. A key that is 180 s old no longer encrypts anything except key
  rounds.
- After a switch, the old key opens late frames for 10 s. Then it is erased.
- From round 1 on, key messages are sealed like frames, in the stream `round`.

## 5. Frames

```
[ clear bytes ][ ciphertext ][ tag 16 ][ number of clear bytes 1 ][ n mod 256, 1 ][ counter 4 ]
```

- The cipher is ChaCha20-Poly1305 with the key `Expand(root_n, "frame", direction ‖ " " ‖ stream, 32)`.
- Each stream has its own key and its own counter, which starts at 0.
- The nonce is eight zero bytes and the counter.
- The clear bytes can be read, but not changed: they are the associated data. Only the picture may have any,
  and only if a browser needs them to cut it into packets.
- The receiver keeps a window of 1,024 counters per stream and refuses a frame that it has seen before.

## 6. Who may send what

| Stream | From the helper | From the person | Before the right code |
|---|---|---|---|
| `sound` | Yes | Yes | Only from the helper |
| `screen` | **Never** | Yes | **No** |
| `data`, short messages | Yes | Yes | Yes |
| `control`, clicks and keys | Yes | **Never** | **Not obeyed** |
| `round`, new keys | Yes | Yes | Yes |

The part that holds the keys enforces this table, not the page. So these hold even if the page has a mistake:

- The screen goes from the person to the helper and never back.
- Nobody can control a helper.
- Before the right code, no picture and no sound of the person leaves the device. The helper has to be heard,
  because somebody has to read the digits aloud.
- While the person has paused, no picture of the screen leaves either. The worker that holds the keys refuses to seal
  one until the page takes the pause back. Sound and key rounds go on.
- A click that comes before the right code is thrown away, and its number is used up. Nobody can keep it and
  deliver it later.

The right code is not a permission to click. That is a second question to the person, and it comes with the
connector.

## 7. The six digits

```
code = first 8 bytes of Derive("code", T_1 ‖ nonce, "code", "", 8), mod 1,000,000
```

`T_1` is the transcript after round 0, and `nonce` the one of the helper. The helper's page shows the code as
`042 917`. **The person's page never shows it.** It asks for it, so the person has to hear it from the helper.

Someone who holds the link and controls the server could sit in between and run one handshake with each side. The
two codes are then different, except for one try in a million. So everything depends on how many tries there are:

- **Nobody can search for a match.** The helper's side commits to its nonce before it sees the answer, and
  reveals it only afterwards. Someone in between has to do the same with the person.
- **Nobody can break off and start over.** Whoever has an ANSWER can already compute which code the person
  expects. If a broken PROOF only ended the round and not the session, someone in between would ask for another
  ANSWER, again and again, until the codes are the same.
- **Nobody can come back too often.** One link sees 8 handshakes at most, also if they were broken off.

That makes 8 in a million for the whole life of a link.

- Spaces and dashes are ignored, and wide digits (`１２３`) count as digits.
- Anything that isn't six digits is not a try.
- The third wrong code erases all keys and ends the session.

**What the code can't do:** it stops someone in between, not a liar. A scammer who has made the link reads out
the right digits.

## 8. What this does not protect

- **The page itself.** Whoever serves the page could serve a changed one.
- **A lost link.** Until the first key round is complete, whoever holds the link can be the person. The helper
  notices by seeing somebody else's screen.
- **Who helps whom.** The server sees two IP addresses in the same room. Without "Relay only", each side also
  learns the other one's address.
- **How much is sent.** Someone who watches the network sees when a session takes place, and about how much
  moves on the screen.
- **What the helper does.** They can record what they see, like with any other program of this kind.
- **Erasing.** Keys are overwritten when they are no longer needed, but a browser may have moved copies around
  in memory.

## 9. How it is checked

- ML-KEM-1024 against the official NIST values, and against a second library. X25519 against RFC 7748.
- A recorded session, recomputed byte by byte by a separate program in another language.
- Every byte of a frame and every seventh of the handshake changed in turn, and each of its edges: nothing
  changed is ever accepted.
- Someone in between, 200 times. Someone who breaks off with messages of every wrong length.
- **The tests themselves are tested:** a tool breaks the code in every small way that it knows, one at a time,
  and at least one test has to notice.

## 10. What is different from tailzap

| | Why |
|---|---|
| Other labels everywhere | A key or a link of one means nothing in the other |
| Roles by who made the link, not by who came first | Nobody can turn the person into the helper |
| `screen` and `control` with one direction each, instead of `video` and `file` | See section 6 |
| The code is typed, not compared, and picture and clicks wait for it | People skip a comparison that they can skip |
| The limit of 8 handshakes is kept next to the keys, not in the page | No mistake in the page can lift it |
