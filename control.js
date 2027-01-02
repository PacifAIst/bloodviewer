// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Helper: turns the mouse, the fingers and the keyboard into wishes for the other computer. The bytes are explained in
// connector/src/wire.blood.

/** The numbers of Windows for keys that aren't letters. */
const KEYS = {
  Backspace: 0x08, Tab: 0x09, Enter: 0x0d, Shift: 0x10, Control: 0x11, Alt: 0x12, Escape: 0x1b, PageUp: 0x21, PageDown: 0x22,
  End: 0x23, Home: 0x24, ArrowLeft: 0x25, ArrowUp: 0x26, ArrowRight: 0x27, ArrowDown: 0x28, PrintScreen: 0x2c, Insert: 0x2d,
  Delete: 0x2e, Meta: 0x5b, ContextMenu: 0x5d, " ": 0x20, "+": 0xbb, "=": 0xbb, ",": 0xbc, "-": 0xbd, ".": 0xbe,
};
for (let at = 1; at <= 12; at++) KEYS[`F${at}`] = 0x6f + at;
const MODIFIERS = ["Control", "Alt", "Shift", "Meta"];

/** A finger that stays for this long means the other button. */
const LONG_MS = 500;
/** Two taps within this time and distance are a double click. */
const TWICE_MS = 350;
const TWICE_PX = 40;
/** A finger that moves less than this hasn't moved. */
const STILL_PX = 10;

/** On phones, the hidden field is never empty, or their keyboards wouldn't tell about Backspace. */
const FILLER = " ".repeat(32);

export const touches = () => matchMedia("(pointer: coarse)").matches;
const two = (value) => [value & 255, (value >> 8) & 255];

export class Control {
  #view;
  #video;
  #field;
  #send;
  #off = new AbortController();
  #move = null;
  /** The modifiers that are down here, and those that the other computer knows about. */
  #down = new Set();
  #told = new Set();
  /** Keys of the bar on the page. They stay pressed until the next other key. */
  #sticky = new Set();
  #wheel = [0, 0];
  #other = false;
  #fingers = new Map();
  #tap = null;
  #typed = "";
  #mac = /mac/i.test(navigator.userAgentData?.platform ?? navigator.platform);
  /** Phones write whole words before they are "finished". Whoever writes Chinese needs to finish them first. */
  #eager = touches() && !/^(zh|ja|ko)/.test(navigator.language);

  #changed;
  /** Whether the other computer is a Mac. */
  #theirMac;

  /** `send` gets the bytes of each wish. `changed` is called when a key of the bar goes down or up. */
  constructor({ view, video, field, mac, send, changed }) {
    [this.#view, this.#video, this.#field, this.#theirMac, this.#send, this.#changed] = [view, video, field, mac, send, changed];
    const on = (target, names, work) => {
      for (const name of names.split(" ")) target.addEventListener(name, work, { signal: this.#off.signal, passive: false });
    };
    on(view, "pointerdown pointermove pointerup pointercancel", (event) => this.#pointer(event));
    on(view, "wheel", (event) => this.#scroll(event));
    on(view, "contextmenu", (event) => event.preventDefault());
    on(document, "keydown keyup", (event) => this.#key(event));
    on(field, "input", ({ isComposing }) => (this.#eager || !isComposing) && this.#write());
    on(field, "compositionend", () => this.#write());
    // Keys that go up somewhere else would stay down there for ever.
    on(window, "blur", () => this.letGo());
    on(document, "visibilitychange", () => document.hidden && this.letGo());
    // The browser closes the page on Ctrl+W without asking, unless it has a reason to ask.
    on(window, "beforeunload", (event) => event.preventDefault());
    view.classList.add("clickable");
    this.#empty();
    if (!touches()) field.focus({ preventScroll: true });
  }

  stop() {
    this.letGo();
    this.#off.abort();
    this.#view.classList.remove("clickable");
    this.#field.blur();
    if (this.#move) cancelAnimationFrame(this.#move.frame);
  }

  letGo() {
    this.#down.clear();
    this.#told.clear();
    this.#sticky.clear();
    this.#changed();
    this.#send(6);
  }

  // ---- The pointer ----

  /** Where on the other screen this is: 0 to 65,535 in both directions. */
  #place({ clientX, clientY }) {
    const box = this.#video.getBoundingClientRect();
    const [wide, high] = [this.#video.videoWidth || 1, this.#video.videoHeight || 1];
    // The picture keeps its shape, so there may be black bars.
    const scale = Math.min(box.width / wide, box.height / high) || 1;
    const part = (at, start, size, full) => {
      const inside = (at - start - (size - full * scale) / 2) / (full * scale);
      return Math.round(Math.min(1, Math.max(0, inside)) * 65_535);
    };
    return [part(clientX, box.left, box.width, wide), part(clientY, box.top, box.height, high)];
  }

  /** Only the newest place counts, once per picture. */
  #goTo(place) {
    if (this.#move) this.#move.place = place;
    else this.#move = { place, frame: requestAnimationFrame(() => this.#arrive()) };
  }

  #arrive() {
    if (!this.#move) return;
    const { place, frame } = this.#move;
    cancelAnimationFrame(frame);
    this.#move = null;
    this.#send(1, ...two(place[0]), ...two(place[1]));
  }

  #button(which, down, place) {
    if (place) this.#goTo(place);
    this.#arrive();
    if (which !== 1) this.#tellModifiers();
    this.#send(2, which, down ? 1 : 0);
    if (!down) this.#unstick();
  }

  #click(which, place) {
    this.#button(which, true, place);
    this.#button(which, false);
  }

  #pointer(event) {
    if (event.pointerType === "touch") return this.#finger(event);
    event.preventDefault();
    const place = this.#place(event);
    if (event.type === "pointermove") {
      this.#goTo(place);
      // While one button is down, others come as movements.
      if (event.button < 0) return;
    }
    if (event.type === "pointercancel") return this.letGo();
    const which = [0, 2, 1][event.button];
    if (which === undefined) return;
    const down = Boolean(event.buttons & [1, 4, 2][event.button]);
    if (down) {
      this.#view.setPointerCapture(event.pointerId);
      this.#field.focus({ preventScroll: true });
      // On a Mac with one button, Ctrl makes it the other one.
      this.#other = this.#mac && which === 0 && event.ctrlKey;
    }
    this.#button(which === 0 && this.#other ? 1 : which, down, place);
  }

  #scroll(event) {
    event.preventDefault();
    const size = [1, 40, 800][event.deltaMode];
    this.#roll(event.deltaX * size * 1.2, -event.deltaY * size * 1.2);
  }

  #roll(x, y) {
    this.#wheel = [this.#wheel[0] + x, this.#wheel[1] + y];
    const whole = this.#wheel.map((part) => Math.max(-32_000, Math.min(32_000, Math.trunc(part))));
    if (!whole[0] && !whole[1]) return;
    this.#wheel = [this.#wheel[0] - whole[0], this.#wheel[1] - whole[1]];
    this.#arrive();
    this.#tellModifiers();
    this.#send(3, ...two(whole[0]), ...two(whole[1]));
  }

  // ---- Fingers ----
  // Tap: click. Long tap: the other button. Tap twice and hold: drag. One finger: move the enlarged picture, or scroll.
  // Two fingers: scroll.

  #finger(event) {
    event.preventDefault();
    const { pointerId: id, clientX: x, clientY: y, type } = event;
    const now = performance.now();
    if (type === "pointerdown") {
      this.#fingers.set(id, { x, y });
      clearTimeout(this.#tap?.timer);
      if (this.#fingers.size > 1) {
        // The second finger makes everything else undone.
        if (this.#tap?.dragging) this.#button(0, false);
        this.#tap = null;
        return;
      }
      const last = this.#tap;
      const again = last?.done && now - last.done < TWICE_MS && Math.hypot(x - last.x, y - last.y) < TWICE_PX;
      const place = again ? last.place : this.#place(event);
      this.#tap = { x, y, place, again, timer: setTimeout(() => this.#long(), LONG_MS) };
      return;
    }
    const finger = this.#fingers.get(id);
    if (!finger) return;
    const [dx, dy] = [x - finger.x, y - finger.y];
    [finger.x, finger.y] = [x, y];
    if (type === "pointermove") {
      if (this.#fingers.size > 1) return this.#roll((-dx * 3) / this.#fingers.size, (dy * 3) / this.#fingers.size);
      const tap = this.#tap;
      if (!tap || tap.used) return;
      if (!tap.moved && Math.hypot(x - tap.x, y - tap.y) < STILL_PX) return;
      if (!tap.moved) {
        tap.moved = true;
        clearTimeout(tap.timer);
        if (tap.again) {
          tap.dragging = true;
          this.#button(0, true, tap.place);
        }
      }
      if (tap.dragging) this.#goTo(this.#place(event));
      else if (this.#view.classList.contains("near")) this.#view.scrollBy(-dx, -dy);
      else this.#roll(-dx * 3, dy * 3);
      return;
    }
    this.#fingers.delete(id);
    const tap = this.#tap;
    if (!tap || this.#fingers.size) return;
    clearTimeout(tap.timer);
    if (tap.dragging) this.#button(0, false, this.#place(event));
    else if (!tap.moved && !tap.used && type === "pointerup") {
      this.#click(0, tap.place);
      tap.done = now;
      return;
    }
    this.#tap = null;
  }

  #long() {
    this.#tap.used = true;
    navigator.vibrate?.(20);
    this.#click(1, this.#tap.place);
  }

  // ---- The keyboard ----
  // Letters come from a hidden field, so that accents, Chinese and phone keyboards work as everywhere else, and arrive as
  // characters. Everything else are keys.

  #key(event) {
    const { key, type, target } = event;
    // Whoever has gone to a button with the keyboard wants to press it.
    if (target.matches?.("button:focus-visible")) return;
    if (key === "F6" && event.ctrlKey) {
      // Nobody may be caught in here without a mouse.
      event.preventDefault();
      this.letGo();
      return document.querySelector("[data-do=enough]").focus({ focusVisible: true });
    }
    // Composing, or a phone that doesn't say which key it was.
    if (event.isComposing || key === "Process" || key === "Unidentified" || key === "Dead") return;
    const down = type === "keydown";
    if (MODIFIERS.includes(key)) {
      if (down) this.#down.add(key);
      else this.#lift(key);
      if (key === "Alt" || key === "Meta") event.preventDefault();
      return;
    }
    if (!down) return key.length > 1 && event.preventDefault();
    const altGraph = event.getModifierState("AltGraph") || (this.#mac && event.altKey && !event.metaKey && !event.ctrlKey);
    const shortcut = (event.ctrlKey || event.altKey || event.metaKey) && !altGraph;
    if (key.length === 1 && !shortcut && !this.#sticky.size) {
      // A letter. It goes into the field, wherever the focus is now.
      if (document.activeElement !== this.#field) this.#field.focus({ preventScroll: true });
      return;
    }
    const code = this.#code(event);
    event.preventDefault();
    if (code) this.press(code);
  }

  /** By its letter, not by its place: Ctrl+A has to be Ctrl+A on every keyboard. */
  #code({ key, code }) {
    if (KEYS[key]) return KEYS[key];
    if (/^[a-z0-9]$/i.test(key)) return key.toUpperCase().charCodeAt(0);
    // On a Greek or Russian keyboard there is no Latin letter, so the place has to do.
    const place = /^(?:Key|Digit)([A-Z0-9])$/.exec(code)?.[1];
    return place ? place.charCodeAt(0) : null;
  }

  /** What Ctrl is on Windows, is Cmd on a Mac. */
  #name = (modifier) => (this.#mac && modifier === "Meta" ? "Control" : modifier);

  /**
   * The other computer hears about Shift, Ctrl and Alt only when something comes with them. So AltGr, which many
   * keyboards report as Ctrl and Alt, doesn't turn an @ into a shortcut.
   */
  #tellModifiers() {
    for (const each of [...this.#down, ...this.#sticky]) {
      const name = this.#name(each);
      if (this.#told.has(name)) continue;
      this.#told.add(name);
      this.#send(4, KEYS[name], 1);
    }
  }

  #lift(modifier) {
    const name = this.#name(modifier);
    const alone = this.#down.delete(modifier) && !this.#told.has(name);
    if (this.#told.delete(name)) this.#send(4, KEYS[name], 0);
    // The Windows key alone opens the start menu.
    else if (alone && name === "Meta") this.press(KEYS.Meta);
  }

  #unstick() {
    if (!this.#sticky.size) return;
    for (const each of [...this.#sticky]) {
      this.#sticky.delete(each);
      if (!this.#down.has(each) && this.#told.delete(each)) this.#send(4, KEYS[each], 0);
    }
    this.#changed();
  }

  /** Down and up at once, so that no key can stay down. A key that is held here repeats by itself. */
  press(code) {
    this.#arrive();
    this.#tellModifiers();
    this.#send(4, code, 1);
    this.#send(4, code, 0);
    this.#unstick();
  }

  /** A key of the bar on the page. */
  tap(name) {
    if (!this.sticks(name)) return this.press(KEYS[name]);
    if (!this.#sticky.delete(name)) this.#sticky.add(name);
    else if (this.#told.delete(name)) this.#send(4, KEYS[name], 0);
    this.#changed();
  }

  /** Whether this key waits for the next one. Alone, the Windows key opens the start menu. On a Mac it is Ctrl. */
  sticks = (name) => MODIFIERS.includes(name) && (name !== "Meta" || this.#theirMac);

  isSticky = (name) => this.#sticky.has(name);

  #empty() {
    this.#typed = this.#field.value = this.#eager ? FILLER : "";
    this.#field.setSelectionRange(this.#typed.length, this.#typed.length);
  }

  /** Compares the field with what it was: what is gone becomes Backspace, and what is new becomes letters. */
  #write() {
    const [before, now] = [[...this.#typed], [...this.#field.value]];
    let same = 0;
    while (same < before.length && before[same] === now[same]) same += 1;
    // A letter from a phone's keyboard, while Ctrl on the bar is pressed: a shortcut.
    if (this.#sticky.size && same === before.length && now.length === same + 1) {
      const code = this.#code({ key: now[same] });
      this.#empty();
      if (code) this.press(code);
      return;
    }
    for (let at = same; at < before.length; at++) this.press(KEYS.Backspace);
    for (const letter of now.slice(same)) {
      if (letter === "\n") this.press(KEYS.Enter);
      else if (letter === "\t") this.press(KEYS.Tab);
      else {
        const code = letter.codePointAt(0);
        this.#send(5, ...two(code), ...two(code >> 16));
      }
    }
    this.#typed = this.#field.value;
    // A new word may start with an empty field. Phones lose their thread if that happens within a word.
    if (!this.#eager || this.#typed.length > 200 || this.#typed.length < 8) this.#empty();
  }

  /** Opens the keyboard of a phone, or closes it. Has to come from a tap. */
  keyboard() {
    if (document.activeElement === this.#field) this.#field.blur();
    else this.#field.focus({ preventScroll: true });
  }
}
