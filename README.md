<!-- Copyright (C) 2026 Manuel Herrador Muñoz
     SPDX-License-Identifier: AGPL-3.0-only -->

<div align="center">

# 🩸 BloodViewer

**Help someone with their computer. One link, and nothing to install to see their screen.**

[**bloodviewer.com**](https://bloodviewer.com) · English, Español, 中文

[![page](https://github.com/PacifAIst/bloodviewer/actions/workflows/page.yml/badge.svg?branch=main)](https://github.com/PacifAIst/bloodviewer/actions/workflows/page.yml)
[![connector](https://github.com/PacifAIst/bloodviewer/actions/workflows/connector.yml/badge.svg?branch=main)](https://github.com/PacifAIst/bloodviewer/actions/workflows/connector.yml)
[![encryption](https://github.com/PacifAIst/bloodviewer/actions/workflows/encryption.yml/badge.svg?branch=main)](https://github.com/PacifAIst/bloodviewer/actions/workflows/encryption.yml)
[![AGPL-3.0](https://img.shields.io/badge/licence-AGPL--3.0-c1121f)](LICENSE)

![On a phone, the helper sees the screen of a computer and has buttons for keys. On the computer, a page says: Your helper can click and type, with Stop and Pause.](docs/pictures/bloodviewer.png)

</div>

> [!WARNING]
> **This is a test version.** Nobody outside the project has reviewed it yet, and our own attack tests aren't finished. Please don't use it for anything that matters.

## How it works

1. **You** open [bloodviewer.com](https://bloodviewer.com), press "Help someone", and send the link.
2. **They** open it on their computer and choose their screen.
3. You read six digits aloud, and they type them. **Now you see their screen.**
4. Do you have to click for them? They say yes and open a tiny program. That's all.

No account, no number, no password. You can help from any device, also from a phone.

| | Can help | Can show the screen | Can be controlled |
|---|---|---|---|
| **Windows** 10, 11 | ✅ | ✅ | ✅ |
| **Mac** | ✅ | ✅ Chrome, Edge, Firefox | ✅ with an Apple chip |
| **Linux** | ✅ | ✅ | ✅ on Wayland, not tried on a real desktop yet |
| **Android, iPhone** | ✅ | – | – |

## Tiny

| | |
|---|---|
| The whole page, encryption and three languages included | **0.3 MB** |
| The program that moves the mouse | **0.5 MB** |
| Its memory while it works, on Windows | **6 MB** |
| Its processor time while nobody moves the mouse | **0 ms in 10 seconds** |

The browser already knows how to capture a screen, compress a film and cross a router. The one thing it can't do is move the mouse. So that is all we have written, in [**Blood**](https://github.com/anomalyco/blood), a language that came out in December 2026: about 1,500 lines, for three systems.

```mermaid
flowchart LR
    H["Helper<br/>any browser"] <-- "screen, voice, clicks<br/>post-quantum, direct" --> P["Page of the person"]
    P -- "inside the same computer" --> C["Blood program<br/>0.5 MB"]
    C --> M["Mouse and keyboard"]
    H -. "sealed greeting" .- R["Small room<br/>at Cloudflare"]
    R -. "sealed greeting" .- P
```

## Getting the program

Only for the person who is helped, and only if somebody has to click for them.

| | |
|---|---|
| **Windows** | It will be in the Microsoft Store. Until then, [build it](#build-it-yourself) |
| **Mac, Linux** | `curl -fsSL https://bloodviewer.com/connect.sh \| sh` |

- The line needs no password, writes only into your own folder, and refuses a file that isn't the right one. [Read it first](web/connect.sh), if you like.
- To remove it: `curl -fsSL https://bloodviewer.com/connect.sh | sh -s -- --remove`
- The program never starts with the computer, never goes on the internet, saves nothing, and ends with the session.
- **Never paste a line because a caller tells you to.**

## Made to be a bad tool for scammers

Remote help is what phone scammers use. So:

- **First question:** "Who wants to see your screen?" If a stranger has called, the page stops there and says what to do.
- **Seeing isn't clicking.** Clicking needs a second yes. After two times no, the helper can't ask again.
- **Your hand comes first.** Move your mouse, and the helper's hand rests. (Wayland doesn't tell us where your mouse is, so there you use "Pause".)
- **"Stop" and "Pause" stay on top of everything.** Close that small window, and the picture stops, too.
- **No silent mode,** no access while you are away, and no setting for either.

It comes from the same author as [Unhand](https://unhand.space), which stops this kind of fraud. The honest limit: a good liar can still talk somebody into every yes.

## Security

- **From device to device.** Screen, voice, clicks and keys are sealed before they leave. The server only introduces the two browsers, and can't read what they say.
- **Two locks at once:** X25519, and ML-KEM-1024 against future quantum computers. An attacker has to break both. It follows the idea of X-Wing, with the stronger ML-KEM and a protocol of its own.
- **No weaker mode.** Without the post-quantum part, there is no session.
- **New keys every 2 minutes.**
- **Nobody in between:** the six digits come from the keys. If somebody sits in the middle, they don't match, and not one picture leaves.
- **The program trusts one address only,** `https://bloodviewer.com`, and can't open files, start programs or read what you copy. There is no message for that.
- **The same source gives the same bytes** on Linux. Build the program yourself, and [compare](#build-it-yourself).

Every byte is described in [docs/PROTOCOL.md](docs/PROTOCOL.md), also [what this does *not* protect](docs/PROTOCOL.md#9-what-this-does-not-protect). The encryption comes from [tailzap](https://github.com/PacifAIst/tailzap).

Have you found a hole? Please [open an issue](https://github.com/PacifAIst/bloodviewer/issues) that says only that, without the details, and we will find a private way.

## Build it yourself

<details>
<summary><b>The page</b> (Rust, Node.js)</summary>

```sh
rustup target add wasm32-unknown-unknown
cargo xtask                       # puts the page into dist/, and fails if it is too large
cd tests && npm ci && npm test    # whole sessions in a real browser
```

</details>

<details>
<summary><b>The program</b> (Blood 0.0.28)</summary>

```sh
cd connector
blood test
BLOOD_CPU=x86-64 blood build bloodviewer.main -o bloodviewer
```

On Linux it needs the headers of X: `libx11-dev libxtst-dev libxrandr-dev`. On a PC with Windows, add `.exe` to the name.

To compare it on a PC with Ubuntu 24.04, run these two. The number has to be the one in [connect.sh](https://bloodviewer.com/connect.sh):

```sh
strip --remove-section=.comment bloodviewer    # the name of your C compiler
sha256sum bloodviewer
```

</details>

| Folder | |
|---|---|
| `web/` | The page: HTML, styles, and a little plain JavaScript |
| `connector/` | The program that moves the mouse, in Blood |
| `crates/` | The encryption, in Rust |
| `signal/` | The room that introduces two browsers |
| `tests/`, `vectors/` | Whole sessions in real browsers, and a second implementation in Python that checks the encryption |
| [`PLAN.md`](PLAN.md) | What is done, what is next, and why |

After every change, robots run whole sessions in Chrome, Edge and Firefox, and use a real mouse and keyboard on Windows, Mac and Linux.

## Licence

Free for everybody under the [AGPL-3.0](LICENSE). Companies that need other terms will get a simple yearly plan. Until then, [open an issue](https://github.com/PacifAIst/bloodviewer/issues).

© 2026 Manuel Herrador Muñoz · [PacifAIst](https://github.com/PacifAIst)

<div align="center">

**[❤️ Donate](https://whydonate.com/fundraising/support-100-free-open-source-github-repositories)** and keep it free

</div>
