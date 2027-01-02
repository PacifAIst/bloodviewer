// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Person: the way to the small program on the same PC that moves the mouse. What both say to each other is in
// connector/src/wire.blood. The program checks everything again: it is the one that has to be careful.

const ADDRESS = "ws://127.0.0.1:47816/3";
const AGAIN_MS = 1_500;

/** So many wishes at most are on the way to the program. All others wait here, where "Stop" throws them away at once. */
const ON_THE_WAY = 32;
/** Nobody is so many clicks and letters ahead. */
const TOO_MANY = 20_000;
/** Two looks at another screen are at least this far apart. */
const NEXT_MS = 300;

const HERE = 0;
const MOVE = 1;
/** Everything that waits doesn't count any more, and nothing stays pressed. */
const FORGET = 7;

/** What the program says, in the order of its numbers. */
const NEWS = [null, "allowed", "resting", "free", "blocked", "asking", "never", "done", "old"];
/** The systems, in the order of the program. The last one doesn't show us the hand of the person. */
export const [WINDOWS, MAC, LINUX, LINUX_BLIND] = [0, 1, 2, 3];

/** How long each wish of the helper is. A movement gets the number of the screen here. */
const SIZES = { 1: 5, 2: 3, 3: 5, 4: 3, 5: 5, 6: 1 };

export class Connector {
  #line = null;
  #tell;
  #timer = null;
  #allowed = false;
  #screens = [];
  #screen = 0;
  #changed = 0;
  #listens = false;
  /** The wishes that the program doesn't have yet, and how many it hasn't finished. */
  #waiting = [];
  #onTheWay = 0;
  system = WINDOWS;
  /** Whether the program that was there speaks another version. It has left, and we look for a new one. */
  old = false;

  /** `tell` gets "found", "old", "asking", "never", "allowed", "resting", "free", "blocked" and "gone". */
  constructor(tell) {
    this.#tell = tell;
    this.#look();
  }

  /** Tries until the program is there. Browsers ask the person before the first try. */
  #look = () => {
    this.#timer = null;
    let line;
    try {
      line = this.#line = new WebSocket(ADDRESS);
    } catch {
      return this.#tell("gone");
    }
    line.binaryType = "arraybuffer";
    let open = false;
    line.onopen = () => {
      open = true;
      this.old = false;
      this.#tell("found");
    };
    line.onmessage = ({ data }) => this.#hear(new Uint8Array(data));
    line.onclose = () => {
      if (this.#line !== line) return;
      this.#line = null;
      if (open && !this.old) return this.#tell("gone");
      this.#timer = setTimeout(this.#look, AGAIN_MS);
    };
  };

  #hear(message) {
    const what = NEWS[message[0]];
    if (what === "done") {
      this.#onTheWay -= message[1];
      return this.#pass();
    }
    if (what === "old") this.old = true;
    if (what !== "allowed") return what && this.#tell(what);
    this.#allowed = true;
    this.#screens = [];
    const view = new DataView(message.buffer);
    this.system = message[1];
    for (let at = 2; at + 8 <= message.length; at += 8) {
      this.#screens.push({ number: view.getUint32(at, true), width: view.getUint16(at + 4, true), height: view.getUint16(at + 6, true) });
    }
    this.#tell("allowed");
  }

  /** Whether the person has let the program in. It stays that way until one of both leaves. */
  get allowed() {
    return this.#allowed;
  }

  get screens() {
    return this.#screens.length;
  }

  /**
   * Finds out which screen the helper sees. `false` means that it isn't a screen, but a window. Browsers don't always
   * say it, and with two screens alike it stays a guess: then the helper has a button for the other one.
   */
  choose(track) {
    const { displaySurface, width, height } = track.getSettings();
    if (displaySurface && displaySurface !== "monitor") return false;
    // Chrome and Edge call a screen "screen:0:0". The first number is the one that the system gives it.
    const number = Number(/^screen:(\d+):/.exec(track.label)?.[1] ?? -1);
    const alike = this.#screens.filter((one) => Math.abs(one.width / one.height - width / height) < 0.02);
    const found = this.#screens.find((one) => one.number === number) ?? alike[0] ?? (displaySurface ? this.#screens[0] : null);
    if (!found) return false;
    this.#screen = this.#screens.indexOf(found);
    return true;
  }

  /** The helper sees another screen than we thought. */
  next() {
    const now = performance.now();
    if (this.#screens.length < 2 || now - this.#changed < NEXT_MS) return;
    this.#changed = now;
    this.#forget();
    this.#screen = (this.#screen + 1) % this.#screens.length;
  }

  #send(...bytes) {
    if (this.#line?.readyState === WebSocket.OPEN) this.#line.send(new Uint8Array(bytes));
  }

  /** Whether the helper's wishes count. "No" works at once: nothing that they wanted before it happens after it. */
  set listens(yes) {
    if (this.#listens && !yes) this.#forget();
    this.#listens = yes && this.#allowed;
  }

  /** Takes what the helper wants, if it has the form of something that our page sends. */
  obey(wish) {
    if (!this.#listens || wish.length !== SIZES[wish[0]]) return;
    const moves = wish[0] === MOVE;
    // Of several places in a row, only the newest counts.
    if (moves && this.#waiting.at(-1)?.[0] === MOVE) this.#waiting.pop();
    this.#waiting.push(moves ? [MOVE, this.#screen, ...wish.subarray(1)] : wish);
    if (this.#waiting.length > TOO_MANY) this.#forget();
    this.#pass();
  }

  #pass() {
    for (; this.#waiting.length && this.#onTheWay < ON_THE_WAY; this.#onTheWay++) this.#send(...this.#waiting.shift());
  }

  #forget() {
    this.#waiting = [];
    this.#send(FORGET);
  }

  /** Call this once a second. Without it, the program ends by itself. */
  tick() {
    this.#send(HERE);
  }

  leave() {
    clearTimeout(this.#timer);
    const line = this.#line;
    this.#line = null;
    line?.close();
  }
}

/** Whether this page may reach the program: "granted", "denied", or "prompt" if the browser is going to ask. */
export async function permission() {
  // The second name is the older one. Browsers that know neither don't ask.
  for (const name of ["loopback-network", "local-network-access"]) {
    try {
      return (await navigator.permissions.query({ name })).state;
    } catch {}
  }
  return "granted";
}

/**
 * The system of this computer if there is a program for it, or `null`. Safari is left out: it doesn't let any page reach
 * a program on the same Mac. That also leaves out iPads, which call themselves Macs.
 */
export function ownSystem() {
  const name = navigator.userAgentData?.platform ?? navigator.userAgent;
  if (/windows/i.test(name)) return WINDOWS;
  if (/mac/i.test(name)) return navigator.userAgentData || /firefox/i.test(navigator.userAgent) ? MAC : null;
  return /linux/i.test(name) && !/android/i.test(navigator.userAgent) ? LINUX : null;
}

/** Opens the program if it came from the Microsoft Store. It asks the person in its own window then. */
export function openInstalled() {
  if (ownSystem() !== WINDOWS) return;
  // Going there with the whole page would close the small window that is on top of everything.
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = "bloodviewer:open";
  document.body.append(frame);
  setTimeout(() => frame.remove(), 60_000);
}
