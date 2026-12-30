// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// The direct connection between the two browsers: one line for sound in both directions, one for the screen of the
// person, and one channel for short messages. It comes from tailzap, by the same author.

/** Enough for a sharp screen. Browsers use less if the line can't take it. */
const MOST_BITS = 12_000_000;

export class Call {
  /** The number of the last offer. */
  number = 0;
  /** What the other side sends. */
  sound = new MediaStream();
  screen = new MediaStream();

  #connection;
  #channel;
  #keys;
  #lines = {};
  #received = 0;
  #heard = performance.now();
  #last = null;

  /** `tell` gets "candidate", "state", "message" and "closed". */
  constructor(keys, servers, relayOnly, tell) {
    this.#keys = keys;
    this.#connection = new RTCPeerConnection({
      iceServers: servers,
      iceTransportPolicy: relayOnly ? "relay" : "all",
      // One port for everything. That connects faster, and routers have less to get wrong.
      bundlePolicy: "max-bundle",
      // Chromium up to version 158 lets frames pass around the encryption, and never says so, if it isn't there from
      // the first moment on. With this, no frame moves at all without it. Other browsers ignore the word.
      encodedInsertableStreams: true,
    });
    this.#connection.onicecandidate = ({ candidate }) => {
      if (candidate) tell("candidate", { address: JSON.stringify(candidate) });
    };
    this.#connection.onconnectionstatechange = () => tell("state", { state: this.#connection.connectionState });
    // Both sides open the same channel, so nobody has to announce it.
    this.#channel = this.#connection.createDataChannel("bloodviewer", { negotiated: true, id: 0 });
    this.#channel.binaryType = "arraybuffer";
    this.#channel.onmessage = ({ data }) => {
      if (data instanceof ArrayBuffer) tell("message", { message: new Uint8Array(data) });
    };
    this.#channel.onclose = () => tell("closed");
  }

  /** Helper: offers a connection. Returns the details for the other browser. */
  async offer() {
    this.#take([
      this.#connection.addTransceiver("audio", { direction: "sendrecv" }),
      this.#connection.addTransceiver("video", { direction: "recvonly" }),
    ]);
    return this.#describe();
  }

  /** Person: takes an offer. Returns the details for the other browser. */
  async answer(offer) {
    await this.accept("offer", offer);
    if (!this.#lines.video) {
      const lines = this.#connection.getTransceivers();
      this.#take(lines);
      for (const line of lines) line.direction = line === this.#lines.video ? "sendonly" : "sendrecv";
    }
    return this.#keep(await this.#connection.createAnswer());
  }

  /** Takes the other browser's details. */
  accept(type, details) {
    return this.#connection.setRemoteDescription({ type, sdp: quiet(details) });
  }

  /**
   * Helper: looks for a new way after the connection was lost. Returns new details. An offer that nobody has answered
   * is taken back, because it may never have arrived.
   */
  async reroute() {
    if (this.#connection.signalingState === "have-local-offer") {
      await this.#connection.setLocalDescription({ type: "rollback" });
    }
    this.number += 1;
    return this.#describe({ iceRestart: true });
  }

  async #describe(options) {
    return this.#keep(await this.#connection.createOffer(options));
  }

  async #keep(own) {
    await this.#connection.setLocalDescription(own);
    return this.#connection.localDescription.sdp;
  }

  /** Puts the encryption on every line, before anything else and without waiting, so no frame takes another way. */
  #take(lines) {
    for (const line of lines) {
      const { kind } = line.receiver.track;
      const name = kind === "video" ? "screen" : "sound";
      line.sender.transform = this.#keys.transform(`${name} out`);
      line.receiver.transform = this.#keys.transform(`${name} in`);
      this.#lines[kind] = line;
    }
    preferFormats(this.#lines.video);
    this.sound.addTrack(this.#lines.audio.receiver.track);
    this.screen.addTrack(this.#lines.video.receiver.track);
    // Every moment that a picture waits is a moment that a click comes late.
    if ("jitterBufferTarget" in RTCRtpReceiver.prototype) this.#lines.video.receiver.jitterBufferTarget = 0;
  }

  /** Person: starts to send the screen. The key worker refuses it before the right code. */
  async show(track) {
    const { sender } = this.#lines.video;
    await sender.replaceTrack(track);
    const settings = sender.getParameters();
    if (!settings.encodings?.length) return;
    settings.encodings[0].maxBitrate = MOST_BITS;
    settings.encodings[0].maxFramerate = 60;
    // Not every browser knows every wish.
    await sender.setParameters(settings).catch(() => {});
  }

  /** Changes the sound that the other side hears. */
  speak(track) {
    return this.#lines.audio?.sender.replaceTrack(track);
  }

  /** One more address where the other browser can be reached. */
  async addAddress(address) {
    try {
      await this.#connection.addIceCandidate(JSON.parse(address));
    } catch {}
  }

  /** Sends a sealed message. */
  send(message) {
    if (this.#channel.readyState === "open") this.#channel.send(message);
  }

  get connected() {
    return this.#connection.connectionState === "connected";
  }

  /**
   * For how long nothing at all has arrived, in milliseconds, how the connection travels, and how the picture is.
   * Browsers send something every second or so, even if nothing moves on the screen.
   */
  async look() {
    const now = performance.now();
    const all = [...(await this.#connection.getStats()).values()];
    const byId = (id) => all.find((entry) => entry.id === id);
    let received = 0;
    for (const entry of all) {
      if (entry.type === "transport" || entry.type === "candidate-pair") received += entry.bytesReceived ?? 0;
    }
    // It can go down too, when the browser forgets an old way.
    if (received !== this.#received) [this.#received, this.#heard] = [received, now];

    // Firefox has no "transport", but marks the pair.
    const chosen = byId(all.find((entry) => entry.type === "transport")?.selectedCandidatePairId);
    const pair = chosen ?? all.find((entry) => entry.type === "candidate-pair" && entry.selected);
    const ends = [byId(pair?.localCandidateId), byId(pair?.remoteCandidateId)];
    const picture = all.find((entry) => /^(in|out)bound-rtp$/.test(entry.type) && entry.kind === "video" && entry.frameWidth);
    const count = picture && (picture.framesDecoded ?? picture.framesEncoded ?? 0);
    const before = this.#last;
    this.#last = { now, count };
    return {
      silent: now - this.#heard,
      relayed: ends.some((end) => end?.candidateType === "relay"),
      size: picture && [picture.frameWidth, picture.frameHeight],
      speed: before?.count !== undefined && picture ? Math.max(0, Math.round(((count - before.count) * 1_000) / (now - before.now))) : 0,
    };
  }

  close() {
    this.#connection.onicecandidate = this.#connection.onconnectionstatechange = null;
    this.#channel.onmessage = this.#channel.onclose = null;
    this.#channel.close();
    this.#connection.close();
  }
}

/**
 * Makes the sound tell nothing to people who watch the packets go by, although they can't open them.
 *
 * Normally, a loud moment gives larger packets than a quiet one, and a number outside of the encryption says how loud
 * it is. Whole phrases have been guessed from that. So all packets get the same size, and that number is left out. A
 * browser sends what the other side asks for, so both sides change what they have received before they use it.
 */
export function quiet(details) {
  const lines = details.split("\r\n");
  const opus = lines.map((line) => /^a=rtpmap:(\d+) opus\//.exec(line)?.[1]).find(Boolean);
  return lines
    .filter((line) => !(line.startsWith("a=extmap:") && line.endsWith("ssrc-audio-level")))
    .map((line) => (opus && line.startsWith(`a=fmtp:${opus} `) && !line.includes("cbr=1") ? `${line};cbr=1` : line))
    .join("\r\n");
}

/**
 * VP9 first, because every byte of it can be encrypted. VP8 if one side doesn't know VP9. Other formats would break
 * when they are encrypted.
 */
function preferFormats(line) {
  const known = RTCRtpReceiver.getCapabilities("video")?.codecs ?? [];
  const formats = ["video/vp9", "video/vp8", "video/rtx"].flatMap((name) =>
    known.filter(({ mimeType, sdpFmtpLine = "" }) => {
      // Profile 0 of VP9 is the one that every browser knows.
      const special = sdpFmtpLine.includes("profile-id=") && !sdpFmtpLine.includes("profile-id=0");
      return mimeType.toLowerCase() === name && !special;
    }),
  );
  if (formats.length) line.setCodecPreferences(formats);
}
