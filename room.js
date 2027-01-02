// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// The connection to the room that introduces the two browsers. The other end is signal/room.js.

const PING_MS = 20_000;
/** Without an answer to a ping for this long, the connection is dead. */
const PATIENCE_MS = 10_000;
/** A connection that needs longer than this to open is not going to. */
const OPENING_MS = 5_000;

/** Why the room has closed a connection. */
export const FULL = 4001;
export const EXPIRED = 4002;
export const REPLACED = 4003;

/** A random name for this tab. It only lets the tab take back its own place after a lost connection. */
function device() {
  let name = null;
  try {
    name = sessionStorage.getItem("device");
  } catch {}
  if (!/^[0-9a-f]{32}$/.test(name)) {
    name = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    try {
      sessionStorage.setItem("device", name);
    } catch {}
  }
  return name;
}

export class Room {
  #socket;
  #since = performance.now();
  // As if an answer had just come, so that the first ping leaves in 20 seconds.
  #pinged = this.#since;
  #heard = this.#since;

  /** `tell` gets "open", "here", "gone", "knock", "letter" and "closed". */
  constructor(room, tell) {
    const scheme = location.protocol === "http:" ? "ws" : "wss";
    this.#socket = new WebSocket(`${scheme}://${location.host}/r/${room}/${device()}`);
    this.#socket.binaryType = "arraybuffer";
    this.#socket.onopen = () => tell("open");
    this.#socket.onclose = ({ code }) => tell("closed", { code });
    this.#socket.onmessage = ({ data }) => {
      this.#heard = performance.now();
      if (typeof data !== "string") tell("letter", { letter: new Uint8Array(data) });
      else if (["here", "gone", "knock"].includes(data)) tell(data);
    };
  }

  send(letter) {
    // While the connection is down, letters are lost. The other side asks again if it matters.
    if (this.#socket.readyState === WebSocket.OPEN) this.#socket.send(letter);
  }

  /** Keeps the connection awake. Returns false if it is dead. */
  tick() {
    const now = performance.now();
    if (this.#socket.readyState === WebSocket.CONNECTING) return now - this.#since < OPENING_MS;
    const quiet = this.#pinged > this.#heard && now - this.#pinged > PATIENCE_MS;
    if (now - this.#pinged >= PING_MS && this.#socket.readyState === WebSocket.OPEN) {
      this.#pinged = now;
      this.#socket.send("ping");
    }
    return !quiet;
  }

  leave() {
    this.#socket.onopen = this.#socket.onmessage = this.#socket.onclose = null;
    this.#socket.close();
  }
}
