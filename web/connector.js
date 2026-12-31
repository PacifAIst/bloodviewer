// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Person: the way to the small program on the same PC that moves the mouse. What both say to each other is in
// connector/src/wire.blood. The program checks everything again: it is the one that has to be careful.

const ADDRESS = "ws://127.0.0.1:47816/1";
const AGAIN_MS = 1_500;

const HERE = 0;
const MOVE = 1;
const LET_GO = 6;

/** What the program says, in the order of its numbers. */
const NEWS = [null, "allowed", "resting", "free", "blocked"];

/** How long each wish of the helper is. A movement gets the number of the screen here. */
const SIZES = { 1: 5, 2: 3, 3: 5, 4: 3, 5: 5, 6: 1 };

export class Connector {
  #line = null;
  #tell;
  #timer = null;
  #allowed = false;
  #screens = [];
  #screen = 0;

  /** `tell` gets "found", "allowed", "resting", "free", "blocked" and "gone". */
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
      this.#tell("found");
    };
    line.onmessage = ({ data }) => this.#hear(new Uint8Array(data));
    line.onclose = () => {
      if (this.#line !== line) return;
      this.#line = null;
      if (open) return this.#tell("gone");
      this.#timer = setTimeout(this.#look, AGAIN_MS);
    };
  };

  #hear(message) {
    const what = NEWS[message[0]];
    if (what !== "allowed") return what && this.#tell(what);
    this.#allowed = true;
    this.#screens = [];
    const view = new DataView(message.buffer);
    for (let at = 1; at + 5 <= message.length; at += 5) {
      this.#screens.push({ id: message[at], width: view.getUint16(at + 1, true), height: view.getUint16(at + 3, true) });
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
    // Chrome and Edge call a screen "screen:0:0". The first number is the one that Windows gives it.
    const number = Number(/^screen:(\d+):/.exec(track.label)?.[1] ?? -1);
    const alike = this.#screens.filter((one) => Math.abs(one.width / one.height - width / height) < 0.02);
    const found = this.#screens.find(({ id }) => id === number) ?? alike[0] ?? (displaySurface ? this.#screens[0] : null);
    if (!found) return false;
    this.#screen = found.id;
    return true;
  }

  /** The helper sees another screen than we thought. */
  next() {
    const at = this.#screens.findIndex(({ id }) => id === this.#screen);
    this.letGo();
    this.#screen = this.#screens[(at + 1) % this.#screens.length].id;
  }

  #send(...bytes) {
    if (this.#line?.readyState === WebSocket.OPEN) this.#line.send(new Uint8Array(bytes));
  }

  /** Passes on what the helper wants, if it has the form of something that our page sends. */
  obey(wish) {
    if (!this.#allowed || wish.length !== SIZES[wish[0]]) return;
    if (wish[0] === MOVE) this.#send(MOVE, this.#screen, ...wish.subarray(1));
    else this.#send(...wish);
  }

  letGo() {
    if (this.#allowed) this.#send(LET_GO);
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

/** The program exists for Windows only. Browsers tell the system in one of two ways. */
export const onWindows = () => /windows/i.test(navigator.userAgentData?.platform ?? navigator.userAgent);
