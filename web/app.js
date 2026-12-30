// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// The page. Everything that happens goes into one queue, and is handled one after the other. Only what browsers
// allow just after a click (the screen, the microphone, the clipboard) starts in the click itself.
//
// This file asks and shows. The rules about who may see what, and when, are kept with the keys: crates/bv-crypto.
import { Call } from "./call.js";
import { Keys } from "./keys.js";
import * as languages from "./languages.js";
import { put, t } from "./languages.js";
import { EXPIRED, FULL, REPLACED, Room } from "./room.js";
import * as connection from "./settings.js";

const GIVE_UP_MS = 30_000;
/** Without a sign of life for this long, the connection counts as lost. */
const SILENCE_MS = 3_000;
const LOST_MS = 60_000;
const REROUTE_AGAIN_MS = 6_000;
/** Two offers have to be this far apart. */
const OFFER_MS = 1_500;

const TRIES = 3;

/** A short message to the helper: the code was right. */
const TRUSTED = 1;

/** Where the link waits in case somebody loads the page again. Gone as soon as there are keys. */
const PLACE = "link";

const $ = (id) => document.getElementById(id);
/** Says something in the language of the page. All words are in languages.js. */
const say = (id, english, ...values) => put($(id), english, ...values);

let settings = connection.load();
let keys;
/** `{ fragment, room, helper }` */
let link = null;
let room = null;
let roomAgain = null;
let roomFailed = 0;
let call = null;
let callNumber = 0;
/** The person's screen, and the own microphone. */
let screen = null;
let microphone = null;
let hasKey = false;
let code = "";
let trusted = false;
/** How many wrong codes are left. Only for the words: the key worker does the counting that matters. */
let left = 0;
let connecting = null;
let failed = false;
let lost = null;
let asked = 0;
let offered = 0;
let awake = null;

// ---- One thing after the other --------------------------------------------------------------------

const queue = [];
let busy = false;

async function tell(work) {
  queue.push(work);
  if (busy) return;
  busy = true;
  while (queue.length) {
    try {
      await queue.shift()();
    } catch (error) {
      console.error(error);
      if (call && !hasKey) over("blocked");
    }
  }
  busy = false;
}

// ---- What is on the page --------------------------------------------------------------------------

const stage = () => document.body.dataset.stage;

function go(name) {
  if (stage() === name) return;
  document.body.dataset.stage = name;
  drawEnds();
  for (const section of document.querySelectorAll("section")) section.hidden = section.dataset.for !== name;
  nameTab();
  const title = document.querySelector(`section[data-for="${name}"] h1`);
  if (title && name !== "home") {
    title.tabIndex = -1;
    title.focus();
  }
  if (name === "type") $("typed").focus();
}

/** Under the drawing: who is who, as this side sees it. */
function drawEnds() {
  // At the end the link is gone already, but nobody has changed places.
  if (stage() === "over") return;
  const isPerson = link && !link.helper;
  say("of-helper", isPerson ? "Your helper" : "You");
  say("of-person", isPerson ? "You" : "The person you help");
}

function nameTab() {
  document.title = t(stage() === "sharing" ? "Sharing your screen – BloodViewer" : "BloodViewer – remote help with one link");
}

const REASONS = {
  stopped: ["Finished", "Nobody sees a screen any more."],
  left: ["They have ended it", "Nobody sees a screen any more. For another time, make a new link."],
  lost: ["The connection is lost", "One of you has no internet any more. Try again with a new link."],
  blocked: ["Your networks don’t let you connect", "Try another network, for example a phone’s hotspot. Or set up a TURN server under “Connection”: one of you is enough."],
  full: ["Two people are here already", "This link works for two. If you should be one of them, ask for a new link."],
  used: ["This link doesn’t work any more", "Links end after a day, or when they were used too often. Ask for a new one."],
  room: ["No internet?", "BloodViewer can’t be reached. Check your connection and try again."],
  elsewhere: ["Open in another tab", "You go on in the other tab. You can close this one."],
  keys: ["Stopped, to be safe", "The two sides don’t have the same keys. Somebody may be in between. Make a new link and send it another way."],
  code: ["Three times the wrong digits", "Nothing of your screen was shown. If your helper really is who you think, ask them for a new link."],
  damaged: ["This link is damaged", "A part of it is missing. Copy all of it, or ask for it again."],
  newer: ["This page is too old for the link", "Load the page again."],
  broken: ["Something went wrong", "Load the page again."],
};

function over(why) {
  const here = stage();
  if (here === "over") return;
  leave();
  const [title, words] = REASONS[why];
  $("over-icon").setAttribute("href", ["stopped", "left", "elsewhere"].includes(why) ? "#check" : "#warn");
  say("over-title", title);
  say("over-text", words);
  go("over");
}

/** Lets go of everything: the screen, the microphone, the connection, the link and all keys. */
function leave() {
  stopCall();
  room?.leave();
  room = null;
  roomAgain = null;
  for (const track of [screen, microphone]) {
    if (track) track.onended = null;
    track?.stop();
  }
  screen = microphone = null;
  keys?.end();
  link = null;
  keep(null);
  hasKey = trusted = false;
  code = "";
  awake?.release().catch(() => {});
  awake = null;
  showTalk();
}

function stopCall() {
  callNumber += 1;
  call?.close();
  call = null;
  connecting = lost = null;
  failed = false;
  $("screen").srcObject = $("sound").srcObject = null;
}

function keep(value) {
  try {
    if (value) sessionStorage.setItem(PLACE, JSON.stringify(value));
    else sessionStorage.removeItem(PLACE);
  } catch {}
}

function kept() {
  try {
    return JSON.parse(sessionStorage.getItem(PLACE));
  } catch {
    return null;
  }
}

// ---- The link and the room --------------------------------------------------------------------------

/** Reads the link in the address bar, and takes it out of there at once. */
function arrive() {
  const fragment = location.hash.slice(1);
  if (fragment) {
    history.replaceState(null, "", location.pathname);
    leave();
    return keys.open(fragment, false);
  }
  const before = kept();
  if (before) return keys.open(before.fragment, before.helper);
  go("home");
}

function hasLink({ helper, fragment, room: name }) {
  link = { fragment, room: name, helper };
  keep({ fragment, helper });
  if (!helper) return go(navigator.mediaDevices?.getDisplayMedia ? "asked" : "phone");
  $("link").value = `${location.origin}/#${fragment}`;
  $("share").hidden = !navigator.share;
  showCopied(false);
  // On a phone, sending comes first.
  const sends = Boolean(navigator.share) && matchMedia("(pointer: coarse)").matches;
  $("share").classList.toggle("main", sends);
  $("copy").classList.toggle("main", !sends);
  say("link-status", "Waiting for them. Keep this page open.");
  go("link");
  enter();
}

function enter() {
  room?.leave();
  roomAgain = null;
  const mine = (room = new Room(link.room, (what, more) => tell(() => (room === mine ? fromRoom(what, more) : null))));
}

async function fromRoom(what, { letter, code: why } = {}) {
  switch (what) {
    case "open":
      roomFailed = 0;
      break;
    case "here":
      // The room is back in the middle of a session. If the session itself is lost, this is the moment to look for a
      // new way.
      if (hasKey) return lost ? reroute() : null;
      return begin();
    case "gone":
      if (!hasKey) {
        stopCall();
        waitAgain();
      }
      break;
    case "knock":
      say(link.helper ? "link-status" : "waiting-status", "Somebody else has opened this link too, and was sent away.");
      break;
    case "letter":
      keys.fromRoom(letter);
      break;
    case "closed":
      room = null;
      if (why === FULL) return over("full");
      if (why === REPLACED) return over("elsewhere");
      if (why === EXPIRED && !hasKey) return over("used");
      roomFailed += 1;
      if (roomFailed > 4 && !hasKey) return over("room");
      roomAgain = performance.now() + (lost ? 1_000 : 500 * 2 ** Math.min(roomFailed, 5));
  }
}

function waitAgain() {
  if (link.helper) {
    say("link-status", "Waiting for them. Keep this page open.");
    go("link");
  } else {
    say("waiting-status", "");
    go("waiting");
  }
}

// ---- The connection ----------------------------------------------------------------------------------

/** Both are here. Starts the handshake. */
async function begin() {
  stopCall();
  const number = callNumber;
  keys.begin();
  call = new Call(keys, connection.servers(settings), settings.relay, (what, more) =>
    tell(() => (number === callNumber ? fromCall(what, more) : null)),
  );
  connecting = performance.now();
  say(link.helper ? "link-status" : "waiting-status", "They’re here. Connecting…");
  if (link.helper) keys.details(0, await call.offer());
}

async function fromCall(what, { address, state, message } = {}) {
  switch (what) {
    case "candidate":
      return keys.address(address);
    case "message":
      return keys.fromChannel(message);
    case "state":
      if (state === "connected") {
        connecting = null;
        failed = false;
        $("sound").srcObject = call.sound;
        await call.speak(microphone);
        meet();
      }
      if (state === "failed") failed = true;
      break;
    case "closed":
      // Firefox also closes the channel when it gives up looking for a way.
      if (connecting !== null) return over("blocked");
      if (hasKey) over(lost === null ? "left" : "lost");
  }
}

/** The connection stands and there is a key: time for the code. */
function meet() {
  if (!hasKey || !call?.connected || trusted) return;
  keep(null);
  if (link.helper) {
    drawCells($("code"), code);
    // Screen readers would say "forty-two thousand".
    $("code").setAttribute("aria-label", code.replace(/\s/g, "").split("").join(" "));
    go("code");
  } else {
    $("typed").value = "";
    left = TRIES;
    drawTyped();
    say("type-status", "");
    go("type");
  }
}

async function fromKeys(what, news) {
  switch (what) {
    case "ready":
      return arrive();
    case "broken":
      return over("broken");
    case "link":
      return hasLink(news);
    case "bad link":
      return over(news.newer ? "newer" : "damaged");
    case "to room":
      return room?.send(news.letter);
    case "to channel":
      return call?.send(news.message);
    case "details":
      if (!call) return;
      if (!link.helper) return keys.details(news.number, await call.answer(news.details));
      // An answer to an offer that was taken back meanwhile is of no use.
      if (news.number === call.number) await call.accept("answer", news.details);
      break;
    case "address":
      return call?.addAddress(news.address);
    case "reroute":
      return reroute();
    case "key":
      hasKey = true;
      code = news.code;
      return meet();
    case "checked":
      return checked(news.answer);
    case "said":
      if (link?.helper && news.message[0] === TRUSTED && !trusted) watch();
      break;
    case "refused":
      return over({ keys: "keys", code: "code", link: "used" }[news.why]);
    case "second":
      return second();
  }
}

// ---- The code, and what comes after it --------------------------------------------------------------

/** `042 917`: a cell for each digit, and a gap in the middle. */
function drawCells(place, digits) {
  const cells = [...digits].map((digit) => {
    const cell = document.createElement("span");
    cell.textContent = digit;
    if (digit === " ") cell.className = "gap";
    return cell;
  });
  place.replaceChildren(...cells);
}

/** What was typed, as six digits at most. Wide digits and spaces are fine. */
const typed = () => $("typed").value.normalize("NFKC").replace(/\D/g, "").slice(0, 6);

function drawTyped() {
  const digits = typed();
  const all = digits.padEnd(6, "\u2007");
  drawCells($("cells"), `${all.slice(0, 3)} ${all.slice(3)}`);
  $("cells").querySelectorAll("span:not(.gap)")[Math.min(digits.length, 5)].classList.add("next");
}

const type = () => keys.typed(typed());

async function checked(answer) {
  if (answer === "not six") return say("type-status", "It has to be six digits.");
  if (answer === "wrong") {
    left -= 1;
    // They stay, so that people can compare them. The next digit replaces them.
    $("typed").focus();
    $("typed").select();
    return say("type-status", "Those are not the right digits. Ask your helper to read them once more. Tries left: {0}", left);
  }
  trusted = true;
  keys.say(new Uint8Array([TRUSTED]));
  await call.show(screen);
  say("sharing-status", "");
  go("sharing");
}

function watch() {
  trusted = true;
  $("screen").srcObject = call.screen;
  say("watch-status", "Here comes their screen…");
  $("screen").onloadeddata = () => say("watch-status", "");
  play($("screen"));
  zoom(false);
  $("full").hidden = !(document.fullscreenEnabled || $("screen").webkitEnterFullscreen);
  go("watch");
  stayAwake();
}

function stayAwake() {
  navigator.wakeLock
    ?.request("screen")
    .then((lock) => (trusted ? (awake = lock) : lock.release()))
    .catch(() => {});
}

/** Some browsers only play after another click. */
const play = (media) => media.play()?.catch(() => {});

/** Runs once a second, also while the page is in the background. */
async function second() {
  const now = performance.now();
  if (room && !room.tick()) {
    room.leave();
    room = null;
    roomAgain = now;
  }
  if (roomAgain !== null && now >= roomAgain && link) enter();
  if (connecting !== null) {
    if (now - connecting > GIVE_UP_MS) return over("blocked");
    // The first try has failed. One more often helps.
    if (failed && now - asked > REROUTE_AGAIN_MS) await reroute();
  }
  if (!call || !hasKey) return;
  const { silent, relayed, size, speed } = await call.look();
  if (connecting !== null) return;
  if (silent < SILENCE_MS) lost = null;
  else if (lost === null) {
    // The connection to the room is probably gone too. As soon as a new one stands, the room says that both are
    // here, and that starts the search.
    lost = asked = now;
    enter();
  } else if (now - lost > LOST_MS) return over("lost");
  else if (now - asked > REROUTE_AGAIN_MS) await reroute();

  const looking = lost === null ? "" : "The connection is lost. Looking for a new way…";
  if (stage() === "watch") {
    if (looking || $("screen").readyState >= 2) say("watch-status", looking);
    const words = relayed ? "{0} × {1} · {2} pictures a second · through your TURN server" : "{0} × {1} · {2} pictures a second · direct";
    if (size) say("route", words, ...size, speed);
  }
  if (stage() === "sharing") say("sharing-status", looking || (relayed ? "Connected through a TURN server." : "Connected directly."));
}

/** Only the helper's side makes offers. The other side asks it to. */
async function reroute() {
  if (!call) return;
  const now = performance.now();
  asked = now;
  if (!link.helper) return keys.reroute();
  // Both sides may ask at the same time.
  if (now - offered < OFFER_MS) return;
  offered = now;
  const details = await call.reroute();
  keys.details(call.number, details);
}

// ---- Buttons ------------------------------------------------------------------------------------------

/** The browser asks which screen. This has to start in the click. */
async function pickScreen() {
  say("asked-status", "");
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: "monitor", frameRate: { ideal: 60 }, width: { max: 2560 }, height: { max: 1600 } },
      audio: false,
      selfBrowserSurface: "exclude",
      surfaceSwitching: "exclude",
      monitorTypeSurfaces: "include",
    });
  } catch (error) {
    const blocked = error.name === "NotAllowedError" && /system/i.test(error.message);
    return say(
      "asked-status",
      blocked
        ? "Your computer doesn’t let the browser see the screen. Allow it in the system settings, under privacy."
        : "Nothing was shared. Press the button again if you want to.",
    );
  }
  const [track] = stream.getVideoTracks();
  tell(() => {
    if (!link || stage() !== "asked") return track.stop();
    screen = track;
    screen.contentHint = settings.smooth ? "motion" : "detail";
    // The browser has a "Stop" of its own.
    screen.onended = () => tell(() => over("stopped"));
    waitAgain();
    enter();
  });
}

async function talk() {
  if (microphone) {
    microphone.stop();
    microphone = null;
  } else {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const [track] = stream.getAudioTracks();
      if (!call) return track.stop();
      microphone = track;
    } catch {
      for (const word of document.querySelectorAll(".talk span")) put(word, "No microphone");
      return;
    }
  }
  showTalk();
  await call?.speak(microphone);
}

function showTalk() {
  for (const button of document.querySelectorAll(".talk")) {
    put(button.querySelector("span"), microphone ? "Stop talking" : "Talk");
    button.setAttribute("aria-pressed", String(Boolean(microphone)));
  }
}

/** The screen of a computer is small on a phone. Closer, one finger moves it around. */
function zoom(near = !$("view").classList.contains("near")) {
  const [view, video] = [$("view"), $("screen")];
  view.classList.toggle("near", near);
  say("zoom-word", near ? "Whole screen" : "Zoom in");
  $("zoom-button").setAttribute("aria-pressed", String(near));
  if (!near) return;
  // As high as the page, or as large as it really is, whichever is larger. But never lost in it.
  const { clientWidth: wide, clientHeight: high } = view;
  const real = video.videoWidth / devicePixelRatio;
  const filled = (high * video.videoWidth) / (video.videoHeight || 1);
  view.style.setProperty("--wide", `${Math.round(Math.max(wide * 1.5, filled, Math.min(real, wide * 3)))}px`);
  view.scrollTo((view.scrollWidth - wide) / 2, (view.scrollHeight - high) / 2);
}

function full() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (document.fullscreenEnabled) $("watch").requestFullscreen().catch(() => {});
  else $("screen").webkitEnterFullscreen?.();
}

function showCopied(done) {
  say("copy-word", done ? "Copied" : "Copy the link");
  $("copy-icon").setAttribute("href", done ? "#check" : "#sheets");
}

async function copy() {
  $("link").select();
  try {
    await navigator.clipboard.writeText($("link").value);
    showCopied(true);
  } catch {
    say("link-status", "Copy the link from the field above.");
  }
}

const ACTIONS = {
  invite: () => tell(() => keys.invite()),
  copy,
  share: () => navigator.share({ title: "BloodViewer", text: t("Open this link on your computer, so that I can help you:"), url: $("link").value }).catch(() => {}),
  screen: pickScreen,
  talk,
  zoom: () => zoom(),
  full,
  stop: () => tell(() => over("stopped")),
  home: () => tell(() => (leave(), go("home"))),
  settings: () => {
    connection.toForm(settings);
    say("test-result", "");
    say("settings-problem", "");
    $("settings").showModal();
  },
  close: () => $("settings").close(),
  test: async () => {
    const read = connection.fromForm();
    if (read.problem || !read.settings.turn) return say("test-result", read.problem ?? "Enter a server first.");
    say("test-result", "Testing…");
    say("test-result", await connection.test(read.settings));
  },
};

document.addEventListener("click", ({ target }) => {
  // Sound that the browser has held back may start now.
  if ($("sound").paused && $("sound").srcObject) play($("sound"));
  ACTIONS[target.closest("[data-do]")?.dataset.do]?.();
});
$("typing").addEventListener("submit", (event) => {
  event.preventDefault();
  tell(type);
});
$("typed").addEventListener("input", () => {
  drawTyped();
  if (typed().length === 6) tell(type);
});
$("settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const read = connection.fromForm();
  if (read.problem) return say("settings-problem", read.problem);
  settings = read.settings;
  connection.save(settings);
  $("settings").close();
});
$("language").addEventListener("change", ({ target }) => {
  languages.change(target.value);
  nameTab();
});
addEventListener("hashchange", () => {
  if (location.hash.length > 1) tell(arrive);
});
document.addEventListener("visibilitychange", () => {
  // The browser takes the lock away when the page is out of sight.
  if (document.visibilityState === "visible" && stage() === "watch") stayAwake();
});

// ---- Start ----------------------------------------------------------------------------------------------

languages.begin();
$("language").value = languages.current();
for (const section of document.querySelectorAll("section")) section.hidden = true;
const fits =
  "RTCRtpScriptTransform" in window && "RTCRtpReceiver" in window && "transform" in RTCRtpReceiver.prototype && "WebAssembly" in window;
if (fits) keys = new Keys((what, news) => tell(() => fromKeys(what, news)));
else go("old");
