// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// The room of BloodViewer, for Cloudflare Workers. It introduces two browsers to each other. After that,
// everything goes directly from one to the other.
//
// The letters that it passes on are sealed with a key from the link, which it never sees. It writes no log and
// stores nothing but the time when a room expires. It comes from tailzap, by the same author.
//
// What it says itself is text, and what people say is binary, so nobody can pretend to be the room.
import { DurableObject } from "cloudflare:workers";

/** The largest letter, and how many of them one connection may send. A session needs about twenty. */
const MAX_LETTER = 16 * 1024;
const MAX_LETTERS = 500;
/** Someone who is silent for this long, although the page sends a ping every 20 seconds, is gone. */
const SILENT_MS = 90_000;
/** Rooms close after a day. */
const DAY_MS = 24 * 60 * 60 * 1_000;

/** Why a connection was closed. */
const FULL = 4001;
const EXPIRED = 4002;
const REPLACED = 4003;
const FLOOD = 4004;
const TOO_BIG = 1009;

const ADDRESS = /^\/r\/([0-9a-f]{32})\/([0-9a-f]{32})$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const [, room] = ADDRESS.exec(url.pathname) ?? [];
    if (!room) return new Response("Not found", { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("This address is for the BloodViewer page only", { status: 426 });
    }
    // Browsers always say which site opens a connection. Other sites have no business here.
    if (request.headers.get("Origin") !== url.origin) {
      return new Response("This room belongs to another site", { status: 403 });
    }
    // There is no TLS version when the room runs on your own computer, without HTTPS.
    const modern = request.cf?.tlsVersion ? request.cf.tlsVersion === "TLSv1.3" : url.protocol === "http:";
    if (!modern) return new Response("BloodViewer needs TLS 1.3", { status: 403 });
    return env.ROOM.get(env.ROOM.idFromName(room)).fetch(request);
  },
};

/** One room for two people. It sleeps whenever nobody is talking to it. */
export class Room extends DurableObject {
  constructor(state, env) {
    super(state, env);
    // Cloudflare gives this answer without waking the room.
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request) {
    const [, , device] = ADDRESS.exec(new URL(request.url).pathname) ?? [];
    if (!device) return new Response("Not found", { status: 404 });
    const others = this.people().filter((other) => {
      const same = this.ctx.getTags(other).includes(device);
      const silent = Date.now() - this.lastSeen(other) > SILENT_MS;
      if (same) dismiss(other, REPLACED, "connected again");
      else if (silent) dismiss(other, EXPIRED, "silent for too long");
      return !same && !silent;
    });
    const [client, server] = Object.values(new WebSocketPair());
    if (others.length > 1) {
      // A refused connection would look like a network error. A closed one can say why.
      server.accept();
      server.close(FULL, "room is full");
      // The two should know that someone else has their link.
      for (const other of others) say(other, "knock");
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server, [device]);
    server.serializeAttachment({ since: Date.now(), letters: 0 });
    await this.ctx.storage.setAlarm(Date.now() + (Number(this.env.ROOM_SECONDS) * 1_000 || DAY_MS));
    if (others.length === 1) for (const one of [others[0], server]) say(one, "here");
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(from, letter) {
    const visitor = from.deserializeAttachment();
    if (typeof letter === "string" || !visitor) return;
    visitor.letters += 1;
    const tooBig = letter.byteLength > MAX_LETTER;
    if (tooBig || visitor.letters > MAX_LETTERS) {
      dismiss(from, tooBig ? TOO_BIG : FLOOD, "too much");
      this.sayToAll("gone");
      return;
    }
    from.serializeAttachment(visitor);
    for (const other of this.people()) if (other !== from) say(other, letter);
  }

  webSocketClose(socket) {
    return this.leave(socket);
  }

  webSocketError(socket) {
    return this.leave(socket);
  }

  alarm() {
    for (const socket of this.people()) dismiss(socket, EXPIRED, "room has expired");
  }

  /**
   * The connections of the people who are here. One that the room has let go of may take a while to end, but it
   * no longer counts.
   */
  people() {
    return this.ctx.getWebSockets().filter((socket) => socket.deserializeAttachment());
  }

  sayToAll(notice) {
    for (const socket of this.people()) say(socket, notice);
  }

  /** When this connection was opened or sent its last ping, whichever was later. */
  lastSeen(socket) {
    const ping = this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0;
    return Math.max(ping, socket.deserializeAttachment().since);
  }

  /** Someone has closed the page or lost the connection. */
  async leave(socket) {
    if (socket.deserializeAttachment()) {
      dismiss(socket, 1000, "bye");
      this.sayToAll("gone");
    }
    if (this.people().length === 0) await this.ctx.storage.deleteAlarm();
  }
}

/** The other end may be gone already. That is not an error. */
function say(socket, message) {
  try {
    socket.send(message);
  } catch {}
}

/** Lets go of a connection. The room forgets it at once, however long it takes to end. */
function dismiss(socket, code, reason) {
  try {
    socket.serializeAttachment(null);
    socket.close(code, reason);
  } catch {}
}
