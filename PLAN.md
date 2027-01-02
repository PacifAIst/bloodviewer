<!-- Copyright (C) 2026 Manuel Herrador Muñoz
     SPDX-License-Identifier: AGPL-3.0-only -->

# BloodViewer: build plan

**Status, 2 January 2027: steps 0 to 4, 6 and 7 are done, and online at [bloodviewer.com](https://bloodviewer.com). A phone sees the screen of a computer without installing anything. If the person says yes, it can also click and type there, through a program of 0.5 MB written in Blood, on Windows, Mac and Linux. For Windows it isn't in the Microsoft Store yet: the package is ready, and only the owner of the account can send it in. Everything else is still a plan.**

Remote help for people who have never done it before. Open a link, press "Share my screen", and the person you trust can see it. If they need to click for you, one tiny program written in [Blood](https://github.com/anomalyco/blood) lets them. Everything is encrypted from device to device with post-quantum keys.

**Four promises:** one link, nothing to install to see, one tiny file to control, and nobody gets in without you.

## 1. The idea

The browser already captures the screen, compresses the video, crosses routers and plays the picture. The one thing it can't do is move the mouse of a PC. So we write only that part.

```mermaid
flowchart LR
    H["Helper<br/>any browser, also on a phone"] <-- "screen, voice, clicks<br/>post-quantum, direct" --> P["Page of the person<br/>who needs help"]
    P -- "clicks and keys<br/>inside the same PC" --> C["Blood connector"]
    C --> M["Mouse and keyboard"]
    H -. "sealed handshake" .- R["Cloudflare room"]
    R -. "sealed handshake" .- P
```

| Piece | What it is | Origin |
|---|---|---|
| Page | One web page for both people | Tailzap, with the screen in place of the camera |
| Room | Introduces the two browsers and can't read what they say | Tailzap's Cloudflare Worker, rewritten as one small file |
| Connector | Receives clicks and keys from the page | New, in Blood |

**Not in version 1:** accounts, unattended access, an Android app, file transfer, extra tools for companies.

## 2. What people do

**One link is everything.** No account, no number, no password, no address to type:

```text
https://bloodviewer.com/#AbC…        47 characters after the #
```

- The part after `#` is the secret: 32 random bytes and a check for typing mistakes. Browsers never send it to a server.
- It opens one session for two people. A third is sent away, and both are told.
- Once the first keys are agreed, the link opens nothing any more. An unused one ends after a day.
- The same link works on every system. The page finds out who is helping and what the device can do.

**The helper**

1. Opens BloodViewer and presses "Help someone".
2. Sends the link by message or email.

No QR code: whoever opens the link shares a screen, so it is always a computer, and a computer can't scan one.

**The person who needs help**

1. Opens the link and answers the scam question (section 5). The browser asks at once which screen to share.
2. Picks the whole screen.
3. Types the six digits that the helper reads out. **Now the helper sees the screen. Nothing was installed.**
4. Only if the helper has to click: says yes on the page and opens the connector. If they take the mouse back, the next time takes one yes.

"Stop" is on screen the whole time. **Voice** is a "Talk" button that is off until somebody presses it. The helper is heard from the start, to read the digits aloud, and the person only after the right code. There is no webcam: people need to see the screen, and a scammer could use one against them.

| System | Can help | Can share the screen | Can be controlled |
|---|---|---|---|
| Windows 10 and 11 | Yes | Yes | Yes |
| Mac | Yes | Yes, in Chrome, Edge or Firefox | Yes, with an Apple chip |
| Linux | Yes | Yes | Yes |
| Android, iPhone | Yes | No, mobile browsers can't | No |

## 3. What we take from Tailzap

| Part | Lines | What happens to it |
|---|---|---|
| `tz-crypto`: keys, rotation, frames | 1,245 | Kept. Only its labels change, from `tailzap v1` to `bloodviewer v1` |
| `tz-cipher`: the worker that holds the keys | 599 | Kept, plus the link and the typed code |
| `tz-wire`: messages | 1,159 | Only what the key worker needs, now a part of it |
| `tz-signal`: the room | 303 | Same rules and same tests, but 150 lines of JavaScript that need no building |
| `tz-web`: the page | 8,834 | The connection and its repairs, written again in plain JavaScript without any library. Look and flow are new |
| Test vectors, network tests, old-browser tests | | Kept, with new recorded values for the new labels |
| `tz-face`, `tz-fx`, `tz-voice` | 7,495 | **Dropped**, together with 1.7 MB of face models |

New labels matter: a key of one product must never mean anything in the other. The author owns Tailzap, so the code can be reused under any licence.

## 4. Post-quantum safety

The protocol comes from Tailzap. [docs/PROTOCOL.md](docs/PROTOCOL.md) describes every byte of it, and what is different.

- **Keys:** X25519 *and* ML-KEM-1024. An attacker has to break both.
- **Rotation:** new keys every 2 minutes. After 3 minutes without new ones, sending stops.
- **No weaker mode.** If the post-quantum layer isn't there, there is no session.
- **Two layers:** the browser's own DTLS stays underneath ours.
- **Screen, voice, clicks and keys** all go through it. The room and any TURN server see only sealed data.
- **Three rules are kept where the keys are,** so that no mistake in the page can break them: the screen only goes to the helper and control only to the person, nothing of the person is shown or obeyed before the right code, and one link sees 8 handshakes at most.
- **The connector has no cryptography.** It talks only to the page on the same PC. Blood's cryptography is unaudited, so we don't use it for any secret.

Encryption doesn't slow anything down: compiled natively on one 2.1 GHz server core, Tailzap's code did a whole key round in 0.34 ms and sealed 3 Gbit/s in network-size pieces. In the browser it runs as WebAssembly. Measured in Node.js on a fast server: a key round takes 1.4 ms, a click less than 0.001 ms, and a picture at 8 Mbit/s and 60 per second 0.08 ms, to seal and open. A picture has 16.7 ms, so even a much slower PC has plenty left. It adds about 130 KB to the page.

**What we may say:** "post-quantum encryption, with no weaker fallback". **What we may not say:** "unbreakable", "audited" or "the first". Nobody outside the project has reviewed it.

## 5. The spirit of Unhand

Remote help is the tool of phone scammers. [Unhand](https://unhand.space) exists to stop them, so BloodViewer must be a poor tool for them.

| Rule | How |
|---|---|
| **Ask first** | Before sharing: "Who wants to see your screen?" *Someone I know, or chose myself* goes on. *Someone who contacted me* leads to a calm page: hang up, call someone you trust. It has no button to go on, and that link stays closed in this browser |
| **See is not control** | Every session starts with seeing only. Control is a second yes, and ends with the session. After two times no, the helper can't ask again |
| **The code is typed, not compared** | The person types the six digits. That proves nobody sits in between |
| **Never hidden** | A small window on top of everything says what the helper can do, with "Stop" and "Pause". Whoever closes it is no longer seen: the picture pauses until the window is back. There is no silent mode, and no setting for one. Safari can't open such a window, so there the buttons are only on the page |
| **Your hand wins** | If the pointer is somewhere that the connector hasn't asked for, the person has moved the mouse, and the helper waits 2 seconds. This needs no spying on the mouse |
| **Nothing stays behind** | The connector ends with the session. It never starts with the PC, never updates itself and saves nothing |
| **Protect the bank** | Before sharing, the page says: close your bank, the helper sees everything. "Pause" hides the screen for a moment, and the part that holds the keys refuses every picture meanwhile |
| **Unhand must catch us** | The connector uses the normal Windows function that marks its clicks as made by a program. It never pretends to be a real mouse. Our tests run Unhand and must see it cut the connection |

People who have Unhand and really want help press its "Pause for half an hour". We don't ask for an exception.

**The honest limit:** the six digits stop an eavesdropper, not a liar. A scammer can read them out too. The question, the warnings and the visible "Stop" are what helps there, and they don't help everybody.

## 6. The Blood connector

One program, one job, about 1,500 lines for three systems. Few enough to read in an evening.

**Where the hype meets the rules.** Blood came out on 22 December 2026 and is at 0.0.28. It is early pre-alpha, its Windows support is experimental, and its ownership checker has known gaps. That is why the connector is so small and holds no secrets.

- Version and SHA-256 of the compiler are pinned. We upgrade on purpose, never automatically.
- Built for old PCs as well (`BLOOD_CPU=x86-64`). Otherwise it needs a processor from about 2013 or newer.
- If Blood lets us down later, the same 1,000 lines can be written in Rust. Nothing else in this plan changes.

### How it talks to the page

- It listens on `127.0.0.1` only, so no other device can reach it. The page connects with a WebSocket.
- **Only our page:** it checks the `Origin` and `Host` of the connection against our exact address, accepts one connection, and refuses everything else.
- **Only with a yes outside of the page:** opening the connector by hand is that yes, and it shows no window. If the page has opened it through a link, it asks in its own window, which no web page can press.
- **Only for now:** page closed, connection lost or 10 seconds of silence means it lets go of all keys and ends.

Chrome, Edge and Firefox ask the person before a page may reach a program on the same PC. The page explains this one click before it appears. Safari doesn't allow the connection at all, so on a Mac the person who shares uses Chrome, Edge or Firefox.

### Messages

Fixed sizes, binary, and nothing else is accepted.

| Message | Content |
|---|---|
| Still here | Once a second from the page |
| Screens | Number and size of each screen (connector to page) |
| Move | Place as a fraction of the shared screen |
| Button, wheel | Which one, down or up, how far |
| Key | Which one, down or up, for shortcuts and special keys. The connector has a short list of allowed ones |
| Text | One character, so that ñ, é and 漢 work whatever keyboard each person has |
| Let go | Nothing stays pressed |
| Resting, free, blocked | The person's hand has won, the helper may go on, or the system protects this window (connector to page) |
| Asking, never | The system is asking the person, or won't allow it at all (connector to page) |

Every byte is in [docs/PROTOCOL.md](docs/PROTOCOL.md), section 8.

There is no message to start a program, read a file or read the clipboard. A stolen page could move the mouse, and nothing more.

### Details that decide whether it feels good

- **Two screens:** Chrome and Edge give the number of the shared one. With other browsers the page compares sizes. If it is wrong, the helper has a button "Other screen".
- **Scaled screens:** the connector works in real pixels, so clicks land in the right place at 125% or 150%.
- **Stuck keys:** everything is released at the end, also after a crash of the page.
- **Many mouse moves:** only the newest place is sent, once per picture, so the pointer never lags behind.
- **Administrator windows:** Windows doesn't let normal programs click there. The page tells the helper, and the person clicks. We don't ask for administrator rights.

### Systems

| | How it clicks | Permission of the system |
|---|---|---|
| Windows | `SendInput` | None |
| Mac | `CGEventPost` | Accessibility, once |
| Linux, X11 | XTest | None |
| Linux, Wayland | XTest through XWayland | The desktop asks the person by itself. Not tried on a real one yet |

Macs need an Apple chip. Intel Macs are refused with a clear word, because nobody has tested them.

## 7. Getting the connector

| System | Main way | Extra |
|---|---|---|
| Windows | Button to the Microsoft Store. Microsoft signs the package, so there should be no warning | `winget install`, with a copy button |
| Mac | `curl -fsSL https://bloodviewer.com/connect.sh \| sh` | Homebrew, later |
| Linux | The same command | deb and rpm, later |

- The Store button comes first because "open a terminal and paste this" is what scammers say. On a Mac and on Linux the command sits behind "You don't have it yet?", with a warning: *never paste a command because a caller tells you to.*
- The script is short and readable, contains the SHA-256 of the file, and refuses anything else. It needs no administrator.
- **The Store's rules that matter to us:**
  - The first lines of the description say that the connector needs a browser and our page.
  - The name in the Store is only "BloodViewer". Descriptions belong in the text.
  - A privacy page is required. Ours is short: we collect nothing.
  - No drivers and no services, which we don't have anyway.
  - An individual account can't publish something that has to ask for payment data. So plans are sold on the website, never in the connector.
  - The rules don't mention programs that click for somebody else. We explain it in the notes for the testers, with a film, and send in a first version early (step 4) to hear a no while it's still cheap.
- On Linux, the same source gives the same bytes on two different computers. So anyone can build the connector again and compare it with the one online. Windows still writes something of its own into the file.
- On Windows, the page opens an installed connector by itself, through a `bloodviewer:` link. A Mac and Linux get no such link: there the connector can't know whether a person or a page has opened it.
- An unsigned file outside of the Store can still be stopped by Smart App Control.

## 8. Connection

- **Direct first:** two devices in the same house talk directly over the local network, and at its speed. The introduction still needs internet for a moment.
- **STUN:** `stun.cloudflare.com:3478`, as in Tailzap.
- **TURN, optional:** for the roughly 1 in 5 connections that don't work directly. The settings have a preset for [ExpressTURN](https://expressturn.com). Everyone enters their own free account. **Ours is never in the page**, where anyone could take it.
  - Free: 1,000 GB a month on port 3478. That is about 275 hours at 8 Mbit/s, if traffic is counted once.
  - Strict company networks may need port 443, which is in the paid plan.
- **Relay only:** hides the internet address of each person from the other.

**Picture:** up to 60 pictures per second if browser, PC and line can do it. Two settings: "Sharp text" (default) and "Smooth movement". How fast it is depends on the browser's encoder and the line, not on Blood.

## 9. Look

The design follows [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill): install it before touching the page, and keep its result in `design/`.

```text
/plugin marketplace add nextlevelbuilder/ui-ux-pro-max-skill
/plugin install ui-ux-pro-max@ui-ux-pro-max-skill
```

**Done, 30 December 2026.** Its generator chose a minimal dark style with **JetBrains Mono** and **IBM Plex Sans**. Its slate and green are replaced by our red on black. What we use, what we changed, the colours with their contrast, and the drawing that goes along every step are in [design/README.md](design/README.md).

**Rules**

- One question and one large button per screen. Words that a grandmother uses: "Share my screen", not "Start session".
- Everything is red, so colour can't mean danger. Warnings have an icon, a title and a filled box.
- Buttons are at least 48 px high with 8 px between them. "Stop" is always in the same place.
- Visible focus, everything works with the keyboard, and dialogs close with Escape.
- Drawn icons, no emoji. No movement for people who asked their device for less.
- Checked at 375, 768, 1024 and 1440 px.
- Fonts come from our own site. Nothing is loaded from anyone else.
- English, Spanish and Chinese from the first day (done in step 2, `web/languages.js`). Each side sees the language of its own browser, and a menu changes it.
- **Donate** button on the first and last page and in the README, to the [same page](https://whydonate.com/fundraising/support-100-free-open-source-github-repositories) as the other projects. Not during a session. The Store allows donations through a secure payment page of somebody else.

## 10. Super light

Limits that the build checks. If one is broken, the build fails.

| | Limit | Measured |
|---|---|---|
| Page, first load, compressed | 500 KB | **278 KB**, of which 151 KB are the encryption, 71 KB the fonts and 11 KB the three languages |
| Connector | 1 MB | **Windows 513 KB, Mac 527 KB, Linux 555 KB** |
| Connector, memory | 15 MB | **6 MB**, of which 2.6 MB are its own. With its window open, 13.6 MB |
| Connector, processor when nobody moves the mouse | about 0% | 0 ms in 10 seconds |
| From link to first picture, on a normal line | 5 s | |
| Click to visible result, same network | 100 ms | |

The numbers come from Windows Server 2025 at GitHub.

**The comparison is our advertisement, so it has to be right.** Sizes of Windows downloads, as other websites reported them in 2026:

| Program | Download |
|---|---|
| **BloodViewer connector** | **0.5 MB, 1 MB or less when finished (goal)** |
| AnyDesk | 5 to 8 MB |
| RustDesk | 13 to 23 MB |
| TeamViewer | 85 to 111 MB |

- Before we publish it, we download each program from its maker on the same day and measure download, installed size and memory ourselves. The page shows date and versions.
- We always say what is compared: ours lets the browser do the work, and has no unattended access or files. Hiding that would cost more trust than the number wins.
- Counting clicks and fields from "I need help" to "they see my screen" is the second comparison. It shows the simplicity.

## 11. Repository and hosting

```
crates/       the encryption and the worker that holds the keys, from Tailzap (Rust)
connector/    the connector (Blood)
store/        the package and the texts for the Microsoft Store
business/     the company edition (BSL 1.1), later
signal/       the Cloudflare room
web/          the page: HTML, styles, fonts, and a little plain JavaScript
xtask/        puts the page together and weighs it
design/       result of UI UX Pro Max, and our colours
vectors/      test values, and the second implementation in Python
tests/        whole sessions in real browsers, and attacks on the connector
docs/         PROTOCOL.md, THREATS.md
```

- **Page:** `bloodviewer.com` on Cloudflare's free plan, deployed from GitHub. `bloodviewer.pages.dev` leads there, and the connector no longer trusts it.
- **Room:** a Worker of its own, `bloodviewer-room`, because Pages can't hold it. Only the page can reach it, and visitors only ever talk to one address.
- **The connector trusts exactly one address,** `https://bloodviewer.com`. Whoever owns that name could use the mouse, so the domain must never run out: automatic renewal on, and two-factor login at the registrar.
- Strict Content Security Policy as in Tailzap, plus exactly one exception for the connector's address on the same PC.
- No statistics, no cookies, no logs of who helped whom.

## 12. Licence and prices

**Free for everybody under the AGPL-3.0. Companies get a plan under the BSL 1.1.**

| Plan | For | Helpers | Price per year | Per month |
|---|---|---|---|---|
| **Free** | Family, friends, schools, associations, trying it out | Any | €0 | €0 |
| **Solo** | One professional | 1 | €49 | about €4 |
| **Team** | Small company | up to 5 | €179 | about €15 |
| **Company** | | up to 25 | €590 | about €49 |
| **Custom** | More helpers, or our code inside a closed product | | from €1,500 | |

Plus VAT. **Only helpers count.** The people who are helped are always free, and sessions and devices aren't counted.

**Why these numbers.** At the end of 2026, comparison sites list TeamViewer Business at €22.90 a month and RustDesk Server Pro from $11.88, both billed yearly. We do less than they do, so we have to be clearly cheaper, and one simple yearly price saves us invoices and support.

**How it works in law**

- The AGPL allows companies to use the code for free as well, and nothing we write can take that away. A company that builds the program itself and follows the AGPL owes us nothing.
- What companies pay for is what they want anyway: the ready-made version with **our page, our room and the signed connector** for work, terms without the duties of the AGPL, an invoice, and later the tools for teams.
- So the terms of our page say: free for private use and for 30 days of trying it at work, then a plan.
- The page asks once, "For yourself or for work?". No nagging, no spying, no session that is cut off. That is a difference to the big ones, and we may say so.
- The company edition is in `business/` under the BSL 1.1: own logo, own room, login with the company's account, list of sessions for the administrator. Every version becomes Apache-2.0 after four years, as in PostQNet.
- The name and the logo are not part of the AGPL, as in Tailzap.
- Contributors accept Tailzap's agreement. Without it, their code couldn't be in the company edition.

**Before the first sale:** a lawyer reads the licence and the terms, and a tax adviser says how to invoice. A payment service that acts as the seller can take care of VAT in other countries.

## 13. Build order

| Step | Build | Done when |
|---|---|---|
| 0 | **Proof of Blood** | **Done, 30 December 2026.** GitHub Actions builds a connector on Windows that moves the pointer when a test page tells it to. Size and memory are known |
| 1 | **Encryption** | **Done, 30 December 2026.** All tests of Tailzap pass with the new labels, and the Python program recomputes a recorded session |
| 2 | **See only, in three languages** | **Done, 30 December 2026.** Two computers on different networks share a screen, and a phone can watch. Works in the newest Chrome, Edge and Firefox, and in Chrome 141 |
| 3 | **Scam question, typed code, Stop** | **Done, 31 December 2026.** Without the right code nothing is shown. A program in between is always noticed |
| 4 | **Control on Windows** | **Done, 31 December 2026,** except for sending it to the Store, which needs the author's account. On a real Windows, a helper with a phone opens Notepad and writes "¡Olé, señor!" |
| 5 | **Attack it** | See section 14 |
| 6 | **Look, with UI UX Pro Max** (done early, right after step 2) | Five people who aren't technical get help without instructions |
| 7 | **The connector everywhere** | **Done, 2 January 2027.** One program for Windows, Mac and Linux that passes the same tests on all three. No window of its own beyond what is there now: the page already says who can click, and has "Stop" on top of everything. The page opens an installed connector by itself |
| 8 | **Launch** | Page online, connector in the Store and in winget, README with a 15-second film. Our own measurements for the comparison are published |

Steps 2 and 3 are useful without the connector, so they can go online first.

**What step 0 has shown**

- Blood 0.0.28 is good enough for this job. It refused one unsafe use of memory in our code, and nothing in it had to be worked around.
- Every change is tested on a real Windows with a real Edge: strangers are refused, "No" and a page that leaves end it, 10 seconds of silence end it, and an unknown message ends it.

**What step 1 has shown**

- 44 tests, a recorded session that a second program in Python recomputes, and a tool that breaks the code in 361 small ways, one at a time. Our tests have to notice each one that can matter.
- That tool found holes in the tests, not in the encryption. They are closed.
- The person's page never shows the code, only asks for it. Otherwise people would copy it instead of listening.

**What step 2 has shown**

- On the real address: 2.1 seconds from the helper's first click to a moving picture, with a robot that clicks at once. A test repeats that after every release.
- Between two browser windows on one computer without a graphics card: 2560 × 1440 at about 45 pictures a second, and a good second from the click to the picture.
- Two homes behind their own routers find each other directly. With strict routers it needs TURN, and the page says so.
- The picture comes back 4 seconds after a cable is plugged in again, and 7 seconds after a phone leaves the Wi-Fi.
- The screen isn't even handed to the connection before the right code. If the page did it by mistake, the key worker refuses it, and a test makes that mistake on purpose.
- On a phone, the screen of a computer is small. So there is a button that brings it closer, and one finger moves it.

**What step 3 has shown**

- Someone in between, with the link *and* the server in their hands, plays the helper for one side and the person for the other, with our own program. The digits don't match, and not one picture leaves. A test repeats this attack.
- Chrome, Edge and Firefox can keep a small window on top of everything. Only Safari can't.
- Three protections switched off on purpose, and each time a test noticed.

**What step 2 has left**

- Real people with a real phone, an iPhone, a Mac and Safari. So far only robots in Chrome, Edge and Firefox have used it.

**What step 4 has shown**

- The whole way works on a real Windows with a real Edge: the page under its real address, the screen as Edge captures it, the browser's question about local programs, a click on exactly the right pixel, and "¡Olé, señor!" in Notepad. This runs again after every change. (The search of the start menu is switched off on GitHub's computers, so there the helper opens Notepad through the "Run" window.)
- The first version had a question on the page, one in the browser and one in the window of the connector. The author tried it: too many. Now the connector asks only if a page has opened it. Without that question, a changed page could open an installed connector and use the mouse of everybody who has ever let it.
- The browser asks only the first time. The question for the screen comes right after the scam question, without a button in between.
- Chrome and Edge refuse the connection until the person allows it. If they press "Block" by mistake, the page says how to undo it, and goes on by itself.
- The first whole runs clicked in the middle of the screen, and there was our own "Pause". So everything stopped, as it should.
- Windows moves the pointer a moment after it is asked. Under load, the connector could have taken its own movement for the person's hand. It waits for it now.
- Microsoft's own test for the Store passes. The package installs, opens through `bloodviewer:`, and leaves nothing behind when it is removed.

**What step 4 has left**

- Real people: a PC with Windows 10 and one with Windows 11 Home, two screens, screens at 125% and 150%, an iPhone, a Mac, and a phone with a Chinese keyboard.
- Without the Store, Windows warns about the program, because nobody has signed it. Some programs that unpack a zip lose the mark for this warning, so not everybody sees it.
- Unhand next to it (step 5).

**What step 7 has shown**

- One proof for three systems: a real browser, the real program, and a window that writes down every click and letter. It types "¡Olé, señor! 漢字 🐱 €" on Windows, on a Mac, and on Linux with an American, a Spanish and a Russian keyboard.
- One line installs the connector on a Mac and on Linux, and one removes it. The test also changes the file on the way, and nothing is installed.
- GitHub's Linux and another one build the same bytes, and so do two Macs at GitHub.
- The Mac test found a real mistake: after an arrow key, shortcuts did nothing. An arrow left its "Fn" mark in the system, and the next Cmd+C carried it. The test now copies and pastes twice.
- A shortcut means the same on both sides: Ctrl+C of the helper arrives as Cmd+C on a Mac.

**What step 7 has left**

- A real Mac, where the system asks once for "Accessibility", and a real Linux desktop with Wayland (Ubuntu, Fedora). GitHub's computers have neither.
- Intel Macs, if anybody asks for them.

**What comes next, in this order (decided by the author on 31 December 2026)**

1. ~~Step 7, the connector for Mac and Linux, and the page opens an installed connector by itself.~~ Done.
2. README.md on GitHub, right after step 7.
3. Step 5, the attack, on all three systems at once.
4. The Microsoft Store.
5. Step 8, the launch.

**Tests still to do**

- *The new address, on real devices:* a whole session on `bloodviewer.com` with the new Windows program, and `www` leads to the main address.
- *Attack on the connector:* random and hostile messages for hours, two pages at once, a page that never finishes a message, starting and stopping in a loop.
- *A malicious helper with a changed page:* floods of clicks and questions, clicks during a pause, after "Only let them look" and after "Stop", and clicks on our own buttons.
- *Unhand next to it:* it has to notice the connector and cut the connection.
- *The room:* floods of connections and links, and whether anybody can lock other people out.
- *The address itself:* what a copy of the page at a similar name can do, and what an old connector does with a new page.
- *Real people and devices:* Windows 10, Windows 11 Home, two screens, 125% and 150%, iPhone, a real Mac (also with Safari as the helper), Linux with Wayland, a Chinese phone keyboard, somebody who isn't technical.

## 14. How it is checked

- **Connector:** another site, a wrong `Host`, a second connection, a message that is too long, too short or random: all refused. Random messages for an hour, without a crash.
- **Scams:** Unhand stops a controlled session. The answer "yes, someone phoned me" never leads to sharing.
- **Encryption:** every byte changed in turn, and nothing changed is accepted. Lost and repeated messages.
- **Network:** two routers in between, the same network, TURN only, and a line that breaks for 10 seconds.
- **Real devices:** a Windows 10 PC, a Windows 11 Home laptop, two screens at different scales, an Android phone, an iPhone.
- **An outside review** before the word "beta" goes away.

## 15. Risks

| Risk | Answer |
|---|---|
| Blood changes or breaks | Pinned version, little code, Rust as the way out |
| Antivirus programs dislike the connector | Store first, no hooks, no driver, no autostart, open source |
| The Store or winget says no | The other one, then a plain download with an honest warning |
| Somebody changes the page on the server | Deployed only from GitHub, and two-factor login everywhere. The connector asks in its own window if a page has opened it. A changed page could still show a false code, and we say so in THREATS.md |
| Scammers use it anyway | Section 5, an address for reports, and no features that they need, such as hidden or unattended access |
| Browsers change the permission for local programs | Tested in every new version. The page falls back to seeing only |

## 16. Launch

Blood is new and people are curious, so the first good programs in it get attention. That lasts weeks, not months: so see-only and the Windows connector are built first. Mac and Linux follow before the launch, as the author wants all three from the first day.

- **The line:** "One link. One megabyte. No strangers." Only if step 0 confirms the megabyte.
- **One sentence:** "Help someone with their computer. Nothing to install to see, a tiny Blood program to click, post-quantum in between."
- **For developers:** the connector's source, its real size, and an honest text about what worked in Blood and what didn't. That is worth more than praise.
- **For everybody else:** the first screen has one line about the size and Blood, and one about the encryption, by wish of the author. Everything else there is about help.
- We say "written in Blood". We don't use their logo, and we say that we don't belong to them.
- The name can sound medical, so "remote help" always stands next to it, above all in the Store.
- Only measured numbers.

## 17. Later, if people ask

A short number to say on the phone instead of a link. Files. Sharing the screen of an Android phone, with a signed app that starts from Tailzap's. Access to your own PC when nobody is there. More tools for companies.
