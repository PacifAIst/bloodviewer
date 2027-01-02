// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// The settings of the connection, for people whose networks need help. They stay in this browser.

const STUN = "stun:stun.cloudflare.com:3478";
const PLACE = "connection";
const FIELDS = ["turn", "turn-user", "turn-pass"];
const TICKS = ["relay", "smooth"];

const field = (id) => document.getElementById(id);

/** Reads what was saved. */
export function load() {
  try {
    return { ...empty(), ...JSON.parse(localStorage.getItem(PLACE)) };
  } catch {
    return empty();
  }
}

const empty = () => ({ turn: "", "turn-user": "", "turn-pass": "", relay: false, smooth: false });

export function toForm(settings) {
  for (const id of FIELDS) field(id).value = settings[id];
  for (const id of TICKS) field(id).checked = settings[id];
}

/** Reads the form. Returns the settings, or says what is wrong with them. */
export function fromForm() {
  const settings = {};
  for (const id of FIELDS) settings[id] = field(id).value.trim();
  for (const id of TICKS) settings[id] = field(id).checked;
  if (settings.turn && !/^turns?:/.test(settings.turn)) settings.turn = `turn:${settings.turn}`;
  if (/\s/.test(settings.turn)) return { problem: "A server address can’t contain spaces." };
  if (settings.turn && !(settings["turn-user"] && settings["turn-pass"])) {
    return { problem: "This server needs a username and a password." };
  }
  if (settings.relay && !settings.turn) return { problem: "“Hide my internet address” needs a server." };
  return { settings };
}

export function save(settings) {
  try {
    localStorage.setItem(PLACE, JSON.stringify(settings));
  } catch {}
}

/** The servers in the form that browsers expect. */
export function servers(settings, onlyTurn = false) {
  const list = onlyTurn ? [] : [{ urls: STUN }];
  if (settings.turn) {
    // Some networks only let the slower way through.
    const plain = !settings.turn.includes("?") && settings.turn.startsWith("turn:");
    const urls = plain ? [settings.turn, `${settings.turn}?transport=tcp`] : [settings.turn];
    list.push({ urls, username: settings["turn-user"], credential: settings["turn-pass"] });
  }
  return list;
}

/** Asks the TURN server for a place. Returns what came of it, in words. */
export async function test(settings) {
  let connection;
  try {
    connection = new RTCPeerConnection({ iceServers: servers(settings, true), iceTransportPolicy: "relay" });
    return await new Promise((done, failed) => {
      connection.onicecandidate = ({ candidate }) => candidate?.candidate.includes(" relay ") && done("Works.");
      connection.onicecandidateerror = ({ errorCode }) => errorCode === 401 && done("Wrong username or password.");
      setTimeout(done, 6_000, "No answer from this server.");
      connection.createDataChannel("test");
      connection
        .createOffer()
        .then((offer) => connection.setLocalDescription(offer))
        .catch(failed);
    });
  } catch {
    return "Your browser doesn’t accept this address.";
  } finally {
    connection?.close();
  }
}
