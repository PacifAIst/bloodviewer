// Copyright (C) 2027 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only
//
// The finished connector against somebody who isn't our page, and against a helper who isn't honest. What they try is
// explained in docs/THREATS.md.
//     node attack.mjs path/to/bloodviewer [seconds of random messages]
import { execFileSync, spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import { appendFileSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { system } from "./system.mjs";

const exe = process.argv[2];
const seconds = Number(process.argv[3] ?? 20);
const PORT = 47816;
const { asks } = system;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n\n"); };
const must = (ok, what) => { say(`${ok ? "✅" : "❌"} ${what}`); if (!ok) process.exitCode = 1; return ok; };
const within = (promise, ms) => Promise.race([promise, sleep(ms).then(() => "too late")]);

// Random, but the same again with the same number.
let seed = Number(process.env.SEED ?? crypto.randomInt(2 ** 31));
const random = (n) => { seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0; const mixed = Math.imul(seed ^ (seed >>> 12), 0x297a2d39); return ((mixed ^ (mixed >>> 15)) >>> 0) % n; };
const pick = (all) => all[random(all.length)];

/* ---- What a page does, without a browser in between ---- */

const HEADERS = [`Host: 127.0.0.1:${PORT}`, "Origin: https://bloodviewer.com", "Upgrade: websocket", "Connection: Upgrade", "Sec-WebSocket-Version: 13", "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ=="];
const REQUEST = ["GET /3 HTTP/1.1", ...HEADERS, "", ""].join("\r\n");

function frame(body, kind = 0x82) {
  const mask = crypto.randomBytes(4);
  return Buffer.from([kind, 0x80 | body.length, ...mask, ...body.map((byte, i) => byte ^ mask[i & 3])]);
}
const GOODBYE = frame([], 0x88);
const FORGET = frame([7]);
const two = (n) => [n & 255, n >> 8];
const move = (x, y) => frame([1, 0, ...two(x), ...two(y)]);
const letter = (code) => frame([5, ...two(code & 0xffff), ...two(code >>> 16)]);

const started = new Set();
function start(more = {}) {
  const child = spawn(exe, { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, ...more } });
  started.add(child);
  child.said = "";
  child.stderr.on("data", (data) => (child.said += data));
  child.ended = new Promise((done) => child.on("exit", (code, signal) => { child.at = performance.now(); started.delete(child); done(code ?? signal); }));
  return child;
}

/** Sends something and returns the first line of the answer, or "silence". An open connection stays open. */
function knock(raw, { pieces = raw.length, patience = 2600 } = {}) {
  return new Promise((done) => {
    const socket = net.connect(PORT, "127.0.0.1");
    socket.setNoDelay(true);
    const over = setTimeout(() => { socket.destroy(); done({ line: "silence" }); }, patience);
    const end = (answer) => { clearTimeout(over); done(answer); };
    socket.on("connect", async () => { for (let at = 0; at < raw.length && !socket.destroyed; at += pieces) { socket.write(raw.subarray(at, at + pieces)); if (pieces < raw.length) await new Promise((r) => setImmediate(r)); } });
    let all = Buffer.alloc(0);
    socket.on("data", (data) => { all = Buffer.concat([all, data]); const at = all.indexOf("\r\n\r\n"); if (at >= 0) { socket.removeAllListeners("data"); end({ line: all.toString("latin1").split("\r\n")[0], socket, rest: all.subarray(at + 4) }); } });
    socket.on("close", () => end({ line: "closed" }));
    socket.on("error", () => {});
  });
}
const welcome = ({ line }) => line.startsWith("HTTP/1.1 101");

/** What the page does: it is let in, the person says yes where there is a question, and the program says "go ahead". */
async function enter() {
  let answer;
  for (let i = 0; i < 40 && !welcome(answer = await knock(Buffer.from(REQUEST))); i++) await sleep(50);
  const { socket, rest } = answer;
  const page = { socket, heard: [], gone: new Promise((done) => socket?.on("close", done)) };
  if (!socket) return page;
  let got = rest;
  const read = (data) => {
    got = Buffer.concat([got, data]);
    while (got.length >= 2 && got.length >= 2 + got[1]) { page.heard.push({ at: performance.now(), body: [...got.subarray(2, 2 + got[1])] }); got = got.subarray(2 + got[1]); }
  };
  read(Buffer.alloc(0));
  socket.on("data", read);
  page.sent = 0;
  page.send = (...all) => socket.write(Buffer.concat(all));
  /** How many wishes are done or forgotten. */
  page.done = () => page.heard.filter(({ body }) => body[0] === 7).reduce((sum, { body }) => sum + body[1], 0);
  page.news = () => page.heard.filter(({ body }) => body[0] > 1 && body[0] < 7);
  if (asks?.always) asks.yes();
  for (let i = 0; i < 500 && !page.heard.length; i++) await sleep(10);
  page.ready = page.heard[0]?.body[0] === 1;
  return page;
}
async function session() {
  const app = start();
  await sleep(300);
  return { app, page: await enter() };
}

/** A helper who wants as much as possible, through our page, which never has more than 32 wishes on the way. */
function flood(page, wish) {
  let on = true;
  const more = () => { if (!on) return; while (page.sent - page.done() < 32) { page.send(wish(page.sent)); page.sent++; } setImmediate(more); };
  more();
  return () => (on = false);
}

/* ---- 1. The door ---- */

const ODD = ["", " ", "\t", "\0", "\r", "\n", ":", "é", "\xff\xfe", "https://bloodviewer.com.evil.example", "https://bloodviewer.com:443", "https://bloodviewer.com/", "https://BloodViewer.com", "http://bloodviewer.com", "null", "https://bloodviewer.com https://evil.example", "https://bloodviewer.com, https://evil.example", `localhost:${PORT}`, "127.0.0.1", `127.1:${PORT}`, "x".repeat(3000), "%0d%0a", "websocket, h2c", "keep-alive, Upgrade", "UPGRADE", "AAAAAAAAAAAAAAAAAAAAAA==", "AAAAAAAAAAAAAAAAAAAAAB==", "=".repeat(24), "a".repeat(25), "13 ", "013", "13, 8"];
const LINES = ["GET /3 HTTP/1.0", "GET / HTTP/1.1", "POST /3 HTTP/1.1", "GET /3/ HTTP/1.1", "GET /3?x HTTP/1.1", "GET  /3 HTTP/1.1", "GET /3 HTTP/1.1 ", "get /3 http/1.1", `GET http://127.0.0.1:${PORT}/3 HTTP/1.1`, "PRI * HTTP/2.0"];

/** The request of our page after an accident. */
function damaged() {
  const lines = [REQUEST.split("\r\n")[0], ...HEADERS, "User-Agent: x"];
  for (let i = 0; i <= random(3); i++) {
    const at = random(lines.length);
    const line = lines[at] ?? "";
    [
      () => lines.splice(at, 1),
      () => lines.splice(at, 0, pick(lines)),
      () => (lines[at] = line.slice(0, line.indexOf(":") + 1) + pick(["", " ", "\t"]) + pick(ODD)),
      () => (lines[at] = line + pick(ODD)),
      () => (lines[at] = pick(ODD) + line),
      () => (lines[at] = pick([line.toUpperCase(), line.toLowerCase()])),
      () => (lines[0] = pick(LINES)),
      () => lines.splice(at, 0, `${pick(["Origin", "ORIGIN", "Origin ", " Origin", "Host", "Sec-WebSocket-Key"])}:${pick(ODD)}`),
      () => lines.sort(() => random(3) - 1),
      () => lines.splice(at, 0, `X-${"a".repeat(random(1200))}: ${"b".repeat(random(2500))}`),
      () => {},
    ][random(11)]();
  }
  const raw = Buffer.from(lines.join("\r\n") + (random(30) ? "\r\n\r\n" : pick(["\r\n", "\n\n", "\r\n\r\n\r\n", "\r\n\r\nmore"])), random(8) ? "latin1" : "utf8");
  if (!random(4)) for (let i = 0; i <= random(3); i++) raw[random(raw.length)] = random(256);
  return random(40) ? raw : crypto.randomBytes(1 + random(6000));
}

/** Whether it may come in: the rules of docs/PROTOCOL.md once more, in another language and written separately. */
function mayEnter(raw) {
  const text = raw.toString("latin1");
  try { new TextDecoder("utf-8", { fatal: true }).decode(raw); } catch { return false; }
  if (raw.length > 4096 || text.indexOf("\r\n\r\n") !== text.length - 4) return false;
  const [first, ...lines] = text.slice(0, -4).split("\r\n");
  const all = {};
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon < 0) return false;
    (all[line.slice(0, colon).toLowerCase()] ??= []).push(line.slice(colon + 1).trim());
  }
  const one = (name, test) => all[name]?.length === 1 && test(all[name][0]);
  return first === "GET /3 HTTP/1.1" && one("host", (it) => it === `127.0.0.1:${PORT}`) && one("origin", (it) => it === "https://bloodviewer.com")
    && one("upgrade", (it) => it.toLowerCase() === "websocket") && one("connection", (it) => it.toLowerCase().includes("upgrade"))
    && one("sec-websocket-version", (it) => it === "13") && one("sec-websocket-key", (it) => /^[A-Za-z0-9+/]{21}[AQgw]==$/.test(it));
}

async function theDoor() {
  say(`The random numbers begin with ${seed}`);
  let [tried, entered, wrong] = [0, 0, 0];
  const complain = (answer, raw) => { wrong++; say(`${answer.line}: ${JSON.stringify(raw.toString("latin1").slice(0, 900))}`); };
  for (const end = performance.now() + seconds * 1000; performance.now() < end; ) {
    const app = start();
    await sleep(300);
    const all = Array.from({ length: 60 }, damaged);
    // A page of another version is a case of its own, below.
    const strangers = all.filter((raw) => !mayEnter(raw) && !(raw[5] > 0x2f && raw[5] < 0x3a && raw[5] !== 0x33));
    const answers = await Promise.all(strangers.map((raw) => knock(raw, random(10) ? {} : { pieces: 1 + random(200) })));
    answers.forEach((answer, i) => { if (welcome(answer)) complain(answer, strangers[i]); answer.socket?.destroy(); });
    tried += strangers.length;
    const friend = all.find(mayEnter);
    if (friend) {
      const answer = await knock(friend);
      if (welcome(answer)) entered++; else complain(answer, friend);
      answer.socket?.destroy();
      if ((await within(app.ended, 5000)) !== 0) complain({ line: "it didn't end" }, friend);
    }
    app.kill();
    await app.ended;
  }
  must(!wrong && tried > 5 * seconds && entered > 2, `${tried} damaged requests were sent away, and ${entered} that were still right got in`);

  // Whoever says nothing doesn't keep the others waiting.
  let app = start();
  await sleep(400);
  const silent = Array.from({ length: 200 }, () => net.connect(PORT, "127.0.0.1").on("error", () => {}));
  await sleep(100);
  const from = performance.now();
  const page = await enter();
  const waited = performance.now() - from;
  must(page.ready && (asks?.always || waited < 1000), `200 silent connections don't block the door: our page was inside after ${waited.toFixed(0)} ms`);
  for (const one of silent) one.destroy();

  // Only one page at a time.
  must(!welcome(await knock(Buffer.from(REQUEST), { patience: 1000 })), "While a page is inside, no second one gets in");
  page.send(GOODBYE);
  must((await within(app.ended, 5000)) === 0, "It ends with its page");
  app = start();
  await sleep(300);
  const both = await Promise.all([1, 2, 3, 4].map(() => knock(Buffer.from(REQUEST), { patience: 1000 })));
  must(both.filter(welcome).length === 1, "Of four pages at the same moment, exactly one gets in");
  for (const { socket } of both) socket?.destroy();
  must((await within(app.ended, 5000)) === 0, "And it ends with that one");

  // A page that has become newer than the program. It hears why it can't come in, and the program makes room for the right one.
  const older = start();
  await sleep(300);
  const { line, rest, socket } = await knock(Buffer.from(REQUEST.replace("/3", "/4")));
  const said = rest?.length ? rest : await within(new Promise((done) => socket?.once("data", done)), 2000);
  must(welcome({ line }) && Buffer.from([0x82, 1, 8]).equals(Buffer.from(said)) && (await within(older.ended, 2000)) === 0, "A page of another version hears that it is one, and the program ends");

  // Somebody else who is logged in at this computer, too.
  if (process.platform !== "win32") {
    app = start();
    await sleep(300);
    const words = ["curl", "-si", "-m", "2", ...HEADERS.slice(1).flatMap((header) => ["-H", header]), `http://127.0.0.1:${PORT}/3`];
    const first = (what, ...more) => spawnSync(what, more, { encoding: "utf8", cwd: "/" }).stdout.split("\r\n")[0];
    const theirs = first("sudo", "-n", "-u", "nobody", ...words);
    must(theirs.startsWith("HTTP/1.1 403"), `Another person's program on this computer is sent away, whatever it says: ${theirs}`);
    const ours = first(...words);
    must(ours.startsWith("HTTP/1.1 101"), `The same words from a program of our own get in: ${ours}`);
    must((await within(app.ended, 5000)) === 0, "And it ends with that one");
  }
}

/* ---- 2. Messages after the yes ---- */

const KEYS = [8, 9, 13, 16, 17, 18, 32, 33, 37, 40, 45, 46, 48, 65, 90, 188];
const wish = () => pick([
  () => [0], () => [1, random(3), random(256), random(256), random(256), random(256)], () => [2, random(3), random(2)],
  () => [3, random(256), pick([0, 255]), random(256), pick([0, 255])], () => [4, pick(KEYS), random(2)],
  () => [5, ...two(pick([0x41, 0xf1, 0x6f22, 0xffff])), 0, 0], () => [6], () => [7],
])();
const WRONG = [
  () => crypto.randomBytes(1 + random(5000)),
  () => frame([8 + random(248), ...crypto.randomBytes(random(20))]),
  () => frame(wish(), pick([0x00, 0x01, 0x02, 0x80, 0x81, 0x83, 0x89, 0x8a, 0xc2, 0xf2])),
  () => Buffer.from([0x82, 126, 0, 5, 1, 2, 3, 4, 5]),
  () => Buffer.from([0x82, 255, 255, 255, 255, 255, 255, 255, 255, 255, 1]),
  () => Buffer.from([0x82, 1, 6]),
  () => frame([]),
  () => frame(pick([[0, 0], [1, 0, 0, 0, 0], [2, 3, 1], [2, 0, 2], [4, 0x5b, 2], [4, 0xff, 1], [4, 0xae, 1], [5, 0, 0, 0, 0], [5, 10, 0, 0, 0], [5, 0, 0xd8, 0, 0], [5, 255, 255, 255, 255], [6, 6], [7, 0]])),
];

async function messages() {
  // Where somebody has to press a button each time, a few are enough.
  let [tried, wrong] = [0, 0];
  for (const end = performance.now() + seconds * 1000; performance.now() < end; tried++) {
    const { app, page } = await session();
    const before = Array.from({ length: random(30) }, () => frame(wish()));
    const last = WRONG[tried % WRONG.length]();
    page.send(...before, last);
    const code = await within(app.ended, 16_000);
    if (code !== 0 || !page.ready) { wrong++; say(`${code}: ${last.toString("hex").slice(0, 200)} ${app.said.slice(0, 2000)}`); app.kill(); }
  }
  must(!wrong && tried > 1, `After each of ${tried} strange messages, the connector has ended in order`);

  // A message that never gets its end.
  const { app, page } = await session();
  const from = performance.now();
  page.send(frame([4, 0x10, 1]), frame([1, 0, 0, 0, 0, 0]).subarray(0, 7));
  const code = await within(app.ended, 20_000);
  must(code === 0 && performance.now() - from < 12_000, `Half a message and then silence: it ends after ${((performance.now() - from) / 1000).toFixed(1)} seconds`);

  // More wishes than our page would ever send.
  const greedy = await session();
  greedy.page.send(...Array.from({ length: 5000 }, () => letter(0x4e00)));
  must((await within(greedy.app.ended, 2000)) === 0, "Whoever sends 5,000 wishes without waiting is no page of ours");
}

/* ---- 3. Stop means stop ---- */

async function stopping() {
  // Chinese letters take longest, because most keyboards don't have them.
  const hanzi = await session();
  const end = flood(hanzi.page, (i) => letter(0x4e00 + (i % 5000)));
  await sleep(1500);
  end();
  const from = performance.now();
  hanzi.page.send(GOODBYE);
  const code = await within(hanzi.app.ended, 5000);
  must(code === 0 && hanzi.app.at - from < 500, `In the middle of a flood, "Stop" works after ${(hanzi.app.at - from).toFixed(0)} ms (${hanzi.page.done()} letters before it)`);

  const { app, page } = await session();
  const enough = flood(page, (i) => move((i * 7919) & 0xffff, (i * 104_729) & 0xffff));
  await sleep(1000);
  must(!page.news().length, `${page.done()} wild movements are never taken for the hand of the person`);
  enough();
  page.send(FORGET);
  await sleep(300);
  must(page.done() === page.sent, `After "forget it", every wish has its receipt: ${page.done()} of ${page.sent}`);
  const [x, y] = system.pointer();
  await sleep(500);
  const [later, below] = system.pointer();
  must(x === later && y === below, `And nothing moves any more (${x}, ${y})`);

  /* ---- 4. The hand of the person wins, however hard the helper tries ---- */
  const [, , width, height] = system.pointer();
  for (const speed of [80, 400]) {
    page.send(move(20_000, 30_000), frame([2, 2, 1]), frame([2, 2, 0]));
    page.sent += 3;
    for (let i = 0; i < 300 && page.done() < page.sent; i++) await sleep(10);
    const stop = flood(page, (i) => [move(20_000, 30_000), frame([6])][i & 1]);
    await sleep(300);
    const before = page.news().length;
    const { over } = await system.hand(speed);
    const moved = performance.now();
    await over;
    await sleep(200);
    stop();
    const [first] = page.news().slice(before);
    must(first?.body[0] === 2 && first.at - moved < 1200, `A hand that moves at ${speed} pixels a second wins against a helper who holds the pointer: noticed after ${first ? (first.at - moved).toFixed(0) : "never, not even after 2000"} ms`);
    const [at] = system.pointer();
    must(at > Math.round((20_000 / 65_535) * (width - 1)) + 10, `The pointer went with the hand (${at}, and not ${Math.round((20_000 / 65_535) * (width - 1))} of ${width} × ${height})`);
    for (let i = 0; i < 500 && page.news().at(-1)?.body[0] !== 3; i++) await sleep(10);
    must(page.news().at(-1)?.body[0] === 3, "After two quiet seconds, the helper may go on");
  }
  page.send(GOODBYE);
  must((await within(app.ended, 5000)) === 0, "The end");
}

/* ---- 5. Screens whose letters are larger ---- */

async function scales() {
  for (const percent of system.scales ?? []) {
    system.scale(percent);
    await sleep(3000);
    const { app, page } = await session();
    const [, , width, height] = system.pointer();
    const places = [[0, 0], [0.25, 0.75], [0.5, 0.5], [1, 1]];
    const wrong = [];
    for (const [right, down] of places) {
      page.send(move(Math.round(right * 65_535), Math.round(down * 65_535)));
      await sleep(300);
      const [x, y] = system.pointer();
      if (x !== Math.round(right * (width - 1)) || y !== Math.round(down * (height - 1))) wrong.push(`${x},${y} instead of ${right},${down}`);
    }
    must(!wrong.length && !page.news().length, `At ${percent} %, the pointer is exactly where it should be (${width} × ${height}) ${wrong}`);
    page.send(GOODBYE);
    await within(app.ended, 5000);
  }
}

/* ---- 6. Somebody else's code inside of ours, where only ours may use the mouse ---- */

async function inside() {
  if (process.platform !== "darwin") return;
  const { stderr } = spawnSync("codesign", ["--display", "--verbose=2", exe], { encoding: "utf8" });
  must(/flags=\S*runtime/.test(stderr), `The system is told to let no other code into ours: ${/flags=\S*/.exec(stderr)}`);
  // The Macs of GitHub run without the protection of the system, so there is nothing to see there.
  if (!/enabled/.test(execFileSync("csrutil", ["status"], { encoding: "utf8" }))) return say("This Mac doesn't protect programs, so that can't be tried here");
  const folder = mkdtempSync(join(tmpdir(), "inside-"));
  const [code, library, victim, mark] = ["code.c", "code.dylib", "victim", "was here"].map((name) => join(folder, name));
  writeFileSync(code, `#include <stdio.h>
    __attribute__((constructor)) static void enter(void) { FILE *f = fopen("${mark}", "w"); if (f) fclose(f); }
    int main(void) { return 0; }`);
  execFileSync("clang", ["-dynamiclib", code, "-o", library]);
  writeFileSync(code, "int main(void) { return 0; }");
  execFileSync("clang", [code, "-o", victim]);
  const app = start({ DYLD_INSERT_LIBRARIES: library });
  await sleep(1500);
  const [runs, entered] = [app.exitCode === null, existsSync(mark)];
  app.kill();
  await app.ended;
  execFileSync(victim, { env: { DYLD_INSERT_LIBRARIES: library } });
  must(existsSync(mark), "Code can be put into a program that isn't protected");
  must(runs && !entered, "It can't be put into ours");
}

/* ---- 7. Again and again ---- */

async function againAndAgain() {
  const times = asks?.always ? 5 : 25;
  let good = 0;
  for (let i = 0; i < times; i++) {
    const { app, page } = await session();
    if (!page.ready) break;
    page.send(frame([4, 0x10, 1]), move(1000, 1000));
    if (i % 3 === 0) page.send(GOODBYE); else if (i % 3 === 1) page.socket.end(); else page.socket.resetAndDestroy();
    if ((await within(app.ended, 5000)) !== 0) break;
    good++;
  }
  must(good === times, `${good} of ${times} times in a row, it started, worked and ended`);
}

try {
  system.move(5, 5);
  for (const part of [theDoor, messages, stopping, scales, inside, againAndAgain]) {
    if (!process.env.ONLY || process.env.ONLY === part.name) { say(`**${part.name}**`); await part(); }
  }
} catch (error) {
  must(false, String(error.stack));
} finally {
  for (const child of started) child.kill("SIGKILL");
}
process.exit();
