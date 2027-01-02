// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// The page's side of the worker that holds the link and the keys. What both say to each other is in
// crates/bv-cipher/src/talk.rs: `[kind 1]`, then for each part `[length 4][bytes]`.

const text = new TextDecoder();

function pack(kind, ...parts) {
  const bytes = parts.map((part) => (typeof part === "string" ? new TextEncoder().encode(part) : part));
  const out = new Uint8Array(1 + bytes.reduce((sum, part) => sum + 4 + part.length, 0));
  const view = new DataView(out.buffer);
  out[0] = kind;
  let at = 1;
  for (const part of bytes) {
    view.setUint32(at, part.length, true);
    out.set(part, at + 4);
    at += 4 + part.length;
  }
  return out;
}

function unpack(message) {
  const view = new DataView(message.buffer, message.byteOffset, message.byteLength);
  const parts = [];
  for (let at = 1; at < message.length; ) {
    const length = view.getUint32(at, true);
    parts.push(message.subarray(at + 4, at + 4 + length));
    at += 4 + length;
  }
  return parts;
}

/** The only script that this page ever starts by itself, and the only one that _headers lets it. */
const own = globalThis.trustedTypes?.createPolicy("keys", { createScriptURL: () => "worker.js" });

const number = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true);
const four = (value) => new Uint8Array(new Uint32Array([value]).buffer);

/** The reports, in the order of their numbers. */
const REPORTS = [
  ["ready"],
  ["link", ([helper], fragment, room) => ({ helper: helper === 1, fragment: text.decode(fragment), room: text.decode(room) })],
  ["bad link", ([newer]) => ({ newer: newer === 1 })],
  ["to room", (letter) => ({ letter })],
  ["to channel", (message) => ({ message })],
  ["details", (which, details) => ({ number: number(which), details: text.decode(details) })],
  ["address", (address) => ({ address: text.decode(address) })],
  ["reroute"],
  ["key", (which, code) => ({ number: number(which), code: text.decode(code) })],
  ["checked", ([answer]) => ({ answer: ["not six", "wrong", "right"][answer] })],
  ["said", (message) => ({ message })],
  ["refused", ([why]) => ({ why: ["keys", "code", "link"][why] })],
  ["second"],
  ["control", (wish) => ({ wish })],
];

export class Keys {
  #worker = new Worker(own?.createScriptURL("") ?? "worker.js", { type: "module" });

  /** `tell` gets every report. The first one is "ready". Nothing may be asked before. */
  constructor(tell) {
    this.#worker.onmessage = ({ data }) => {
      const [name, read = () => ({})] = REPORTS[data[0]];
      tell(name, read(...unpack(data)));
    };
    this.#worker.onerror = () => tell("broken", {});
  }

  #order(...message) {
    const bytes = pack(...message);
    // The worker gets the message itself, not a copy, so no secret stays behind.
    this.#worker.postMessage(bytes, [bytes.buffer]);
  }

  invite = () => this.#order(0);
  open = (fragment, helper) => this.#order(1, new Uint8Array([helper ? 1 : 0]), fragment);
  begin = () => this.#order(2);
  details = (which, details) => this.#order(3, four(which), details);
  address = (address) => this.#order(4, address);
  reroute = () => this.#order(5);
  fromRoom = (letter) => this.#order(6, letter);
  fromChannel = (message) => this.#order(7, message);
  say = (message) => this.#order(8, message);
  typed = (code) => this.#order(9, code);
  end = () => this.#order(10);
  /** Helper: something for the mouse or the keyboard of the other computer. */
  control = (wish) => this.#order(12, wish);
  /** Whether the screen is hidden for a while. No picture and no click passes then, whatever the page does. */
  hide = (hidden) => this.#order(11, new Uint8Array([hidden ? 1 : 0]));

  /** Sends the frames of one line through the worker: "sound out", "sound in", "screen out", "screen in". */
  transform = (way) => new RTCRtpScriptTransform(this.#worker, way);
}
