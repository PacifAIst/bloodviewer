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

/** Short messages to the helper: the code was right, the screen is hidden for a while, and it is back. */
const TRUSTED = 1;
const PAUSED = 2;
const BACK = 3;

/** Where the link waits in case somebody loads the page again. Gone as soon as there are keys. */
const PLACE = "link";
/** The rooms of links that came from a stranger. They stay closed here, for as long as a link lives, and longer. */
const CLOSED = "closed";
const CLOSED_MS = 3 * 24 * 60 * 60 * 1_000;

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
/** Whether the screen is hidden for a while, on both sides. */
let paused = false;
/** The small window that stays on top of everything, while there is one. */
let small = null;
let noteTimer = 0;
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
  // Before the question is answered, nobody knows whether they are a helper.
  const sender = stage() === "question" ? "Whoever sent the link" : "Your helper";
  say("of-helper", isPerson ? sender : "You");
  say("of-person", isPerson ? "You" : "The person you help");
}

function nameTab() {
  const words = paused ? "Paused" : "Sharing your screen – BloodViewer";
  document.title = t(stage() === "sharing" ? words : "BloodViewer – remote help with one link");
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

/** Says something for a few seconds, wherever people are. */
function note(words) {
  say("note", words);
  $("note").hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => ($("note").hidden = true), 10_000);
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
  hasKey = trusted = paused = false;
  document.body.removeAttribute("data-paused");
  closeSmall();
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

/** The links that this browser doesn't open any more. */
function closedRooms() {
  try {
    const all = Object.entries(JSON.parse(localStorage.getItem(CLOSED)) ?? {});
    return Object.fromEntries(all.filter(([, since]) => Date.now() - since < CLOSED_MS));
  } catch {
    return {};
  }
}

/** Somebody has contacted this person first. There is no way back for this link, or a scammer would explain it. */
function stranger() {
  if (!link) return;
  try {
    // The name of the room says nothing about the secret in the link.
    localStorage.setItem(CLOSED, JSON.stringify({ ...closedRooms(), [link.room]: Date.now() }));
  } catch {}
  leave();
  go("scam");
}

function hasLink({ helper, fragment, room: name }) {
  link = { fragment, room: name, helper };
  keep({ fragment, helper });
  if (!helper) {
    if (name in closedRooms()) return leave(), go("scam");
    return go(navigator.mediaDevices?.getDisplayMedia ? "question" : "phone");
  }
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
      note("Somebody else has opened this link too, and was sent away.");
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
      if (link?.helper) heard(news.message[0]);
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
  // The digits were just typed, so the browser still allows this. The helper doesn't wait for it.
  openSmall();
  keys.say(new Uint8Array([TRUSTED]));
  await call.show(screen);
  say("sharing-status", "");
  drawPaused();
  go("sharing");
}

/** Helper: what the person's page says. */
function heard(what) {
  if (what === TRUSTED && !trusted) watch();
  if (trusted && (what === PAUSED || what === BACK)) {
    paused = what === PAUSED;
    drawWatch();
  }
}

/** Person: hides the screen for a while, or shows it again. The key worker keeps to it, whatever happens here. */
async function pause(hide) {
  if (!trusted || !call || link.helper || paused === hide) return;
  paused = hide;
  keys.hide(hide);
  drawPaused();
  await call.show(hide ? null : screen);
  keys.say(new Uint8Array([hide ? PAUSED : BACK]));
}

function drawPaused() {
  document.body.toggleAttribute("data-paused", paused);
  nameTab();
  say("sharing-title", paused ? "Paused" : "Your helper sees your screen");
  say("sharing-words", paused ? "Your helper sees nothing now. Press “Go on” to show your screen again." : "They can only look. They can’t click or type.");
  for (const place of [document, small?.document]) {
    for (const word of place?.querySelectorAll(".pause-word") ?? []) put(word, paused ? "Go on" : "Pause");
  }
  document.querySelector(".pause-icon").setAttribute("href", paused ? "#play" : "#pause");
  $("small-hint").hidden = !small;
  if (!small) return;
  small.document.body.toggleAttribute("data-paused", paused);
  put(small.document.getElementById("small-title"), paused ? "Paused" : "Your helper sees your screen");
}

/**
 * A window that stays on top of everything, so that nobody forgets that they are seen, and "Stop" is always near.
 * Browsers open it only just after a click or a key. Safari has nothing like it, and shows its own sign instead.
 */
async function openSmall() {
  if (small || !window.documentPictureInPicture) return;
  let made;
  try {
    made = await documentPictureInPicture.requestWindow({ width: 360, height: 168, disallowReturnToOpener: true });
  } catch {
    return;
  }
  // The session may be over by now.
  if (!trusted) return made.close();
  small = made;
  const page = made.document;
  const look = page.createElement("link");
  look.rel = "stylesheet";
  look.href = new URL("style.css", location.href).href;
  page.head.append(look);
  page.title = "BloodViewer";
  page.documentElement.lang = document.documentElement.lang;
  page.body.className = "small-window";
  page.body.append(page.importNode($("small").content, true));
  languages.adopt(page.body);
  page.addEventListener("click", clicked);
  // Whoever closes it doesn't want to be seen any more, or doesn't know what it was. Both are safe this way.
  made.addEventListener("pagehide", () => {
    if (small !== made) return;
    small = null;
    tell(async () => {
      if (!trusted) return;
      await pause(true);
      drawPaused();
    });
  });
  drawPaused();
}

function closeSmall() {
  const old = small;
  small = null;
  old?.close();
}

/** The button for both: from the page it also brings the small window back. */
async function pauseOrGoOn() {
  if (paused) await openSmall();
  tell(() => pause(!paused));
}

function watch() {
  trusted = true;
  $("screen").srcObject = call.screen;
  $("screen").onloadeddata = drawWatch;
  drawWatch();
  play($("screen"));
  zoom(false);
  $("full").hidden = !(document.fullscreenEnabled || $("screen").webkitEnterFullscreen);
  go("watch");
  stayAwake();
}

/** The words on top of the other screen. */
function drawWatch() {
  $("watch").toggleAttribute("data-paused", paused);
  const waits = $("screen").readyState < 2 ? "Here comes their screen…" : "";
  const looking = "The connection is lost. Looking for a new way…";
  say("watch-status", lost !== null ? looking : paused ? "They have paused. You see their screen again when they press “Go on”." : waits);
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

  if (stage() === "watch") {
    drawWatch();
    const words = relayed ? "{0} × {1} · {2} pictures a second · through your TURN server" : "{0} × {1} · {2} pictures a second · direct";
    if (paused) say("route", "");
    else if (size) say("route", words, ...size, speed);
  }
  const looking = "The connection is lost. Looking for a new way…";
  if (stage() === "sharing") say("sharing-status", lost !== null ? looking : (relayed ? "Connected through a TURN server." : "Connected directly."));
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
  known: () => tell(() => (link ? go("asked") : null)),
  stranger: () => tell(stranger),
  pause: pauseOrGoOn,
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

function clicked({ target }) {
  // Sound that the browser has held back may start now.
  if ($("sound").paused && $("sound").srcObject) play($("sound"));
  ACTIONS[target.closest("[data-do]")?.dataset.do]?.();
}
document.addEventListener("click", clicked);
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
