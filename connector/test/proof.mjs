// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only
//
// The finished connector on a real Windows, Mac or Linux, with a real browser, and somebody who presses "Yes".
//     node proof.mjs path/to/bloodviewer cert.pem key.pem
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync, statSync } from "node:fs";
import https from "node:https";
import net from "node:net";
import puppeteer from "puppeteer-core";
import { system } from "./system.mjs";

const [exe, cert, key] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n\n"); };
const must = (ok, what) => { say(`${ok ? "✅" : "❌"} ${what}`); if (!ok) process.exitCode = 1; return ok; };

const { pointer, asks } = system;
const park = () => system.move(5, 5);

/** With these words, as an installed program that a page has opened. Without them, as somebody who opens it by hand. */
const BY_PAGE = asks?.always ? [] : ["--from-page"];
const started = [];
function start(...words) {
  const child = spawn(exe, words, { stdio: "ignore" });
  started.push(child);
  child.ended = new Promise((r) => child.on("exit", (code) => { child.code = code; r(code); }));
  return child;
}
const within = (promise, ms) => Promise.race([promise, sleep(ms).then(() => "too late")]);

/** Sends raw bytes and returns the first answer. */
const knock = (text) => new Promise((resolve) => {
  let all = "";
  const s = net.connect(47816, "127.0.0.1", () => s.write(text));
  s.on("data", (d) => { all += d.toString("latin1"); });
  s.on("close", () => resolve(all)); s.on("error", () => resolve(all || "error"));
  setTimeout(() => { s.destroy(); resolve(all || "silence"); }, 4000);
});
const request = (origin, host) => `GET /3 HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${origin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`;

const size = statSync(exe).size;
say(`**Size of the connector: ${(size / 1024).toFixed(0)} KB (${size} bytes)**`);
must(size <= 1024 * 1024, "It is smaller than 1 MB");

// Our page, under its real address. Only this browser is told that the address is on this PC.
const page = readFileSync(new URL("page.html", import.meta.url));
const server = https.createServer({ cert: readFileSync(cert), key: readFileSync(key) }, (_, res) => res.setHeader("content-type", "text/html").end(page)).listen(8443);
const browser = await puppeteer.launch({
  executablePath: system.browser,
  headless: true,
  // Both addresses lead to this computer, so no proxy is needed for them.
  env: { ...process.env, no_proxy: "bloodviewer.com,evil.example", NO_PROXY: "bloodviewer.com,evil.example" },
  args: ["--host-resolver-rules=MAP bloodviewer.com 127.0.0.1:8443,MAP evil.example 127.0.0.1:8443", "--ignore-certificate-errors", "--no-first-run", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])],
});
say(`Browser: ${await browser.version()}`);
const open = async (address) => { const tab = await browser.newPage(); await tab.goto(address); return tab; };
const title = async (tab, wanted) => { for (let i = 0; i < 100; i++) { if ((await tab.title()) === wanted) return true; await sleep(100); } return false; };

try {
  const ours = "https://bloodviewer.com/";
  const allowed = async () => {
    const app = start();
    await sleep(700);
    const tab = await open(ours);
    if (asks?.always) must(asks.yes(), "This system always asks");
    must(await title(tab, "allowed"), "The helper may begin");
    if (asks && !asks.always) must(asks.open() === 0, "Whoever opens it by hand has said yes, and sees no window at all");
    return { app, tab };
  };
  const heard = (tab) => tab.evaluate(() => window.heard);
  /** What is new since the first message, without the receipts for wishes. */
  const news = async (tab) => (await heard(tab)).slice(1).filter(([kind]) => kind !== 7);
  const send = (tab, work, ...more) => tab.evaluate(work, ...more);
  const until = async (test, ms = 5000) => { for (let i = 0; i * 100 < ms; i++) { const it = await test(); if (it) return it; await sleep(100); } return null; };

  // 1. Strangers.
  park();
  let app = start();
  await sleep(1000);
  must((await knock(request("https://evil.example", "127.0.0.1:47816"))).startsWith("HTTP/1.1 403"), "Another site is refused");
  must((await knock(request("https://bloodviewer.com", "evil.example:47816"))).startsWith("HTTP/1.1 403"), "Our address with a wrong host is refused");
  must(!(await knock("x".repeat(9000))).includes("101"), "A flood is refused");
  must(await title(await open("https://evil.example/"), "refused"), "Another site in a real browser is refused");

  app.kill();
  await app.ended;
  let [x, y] = [0, 0];

  // 2. Nobody came for a while, so it says what it is. Then our page comes, and the person says no. A page has opened
  // this one, so it asks.
  if (asks) {
    app = start(...BY_PAGE);
    await sleep(4000);
    must(asks.words().startsWith("BloodViewer is ready."), "Without a page, the program says what it is for");
    const no = await open(ours);
    must(await title(no, "asked"), "Our page reaches the connector from a real browser");
    must(await until(() => asks.words().startsWith("Let your helper click and type")), "The question takes the place of the first window");
    must(asks.no(), "The person is asked");
    must((await within(app.ended, 5000)) === 0, "After a No, the connector ends");
    [x, y] = pointer();
    must(x === 5 && y === 5, `The pointer hasn't moved (${x}, ${y})`);
    await no.close();
    app = start(...BY_PAGE);
    await sleep(700);
    const yes = await open(ours);
    must(await title(yes, "asked"), "It asks again next time");
    must(asks.yes(), "The person says yes");
    must(await title(yes, "allowed"), "The page hears that it may go on");
    await yes.close();
    must((await within(app.ended, 5000)) === 0, "And it ends with the page");
  } else {
    app = start("--from-page");
    await sleep(700);
    const other = await open(ours);
    must((await within(app.ended, 5000)) === 0, "Where it can't ask, no page may open it");
    await other.close();
  }

  // 3. The person says yes. A window writes down everything that arrives.
  const watcher = await system.watch();
  const watched = () => watcher.look();
  let tab;
  ({ app, tab } = await allowed());
  const [, , w, h] = pointer();
  const [hello] = await heard(tab);
  const number = hello[2] + 256 * hello[3] + 65536 * hello[4];
  must(hello[0] === 1 && hello.length === 10 && hello[6] + 256 * hello[7] === w && hello[8] + 256 * hello[9] === h, `It knows the screen: ${w} × ${h}, number ${number}`);
  must(hello[1] === system.number, `It knows the system: ${system.name}`);
  const screen = 0;
  const part = (at, size) => Math.round((at * 65535) / (size - 1));

  await send(tab, async (screen) => { for (let i = 0; i <= 200; i++) { send(to(screen, i * 160, i * 80)); await new Promise((r) => setTimeout(r, 5)); } }, screen);
  for (const [px, py] of [[0, 0], [w - 1, h - 1], [w - 1, 0], [333, 222]]) {
    await send(tab, (screen, x, y) => send(to(screen, x, y)), screen, part(px, w), part(py, h));
    await sleep(300);
    [x, y] = pointer();
    must(x === px && y === py, `The pointer is at exactly ${px}, ${py} (${x}, ${y})`);
  }
  must(!(await news(tab)).length, "Its own movements are never taken for the hand of the person");

  await send(tab, (screen) => send([2, 0, 1], [2, 0, 0]), screen);
  const click = await until(async () => (await watched()).log.find((line) => line.startsWith("down Left")));
  must(/^down Left 33[123],22[012]$/.test(click), `A click lands where the pointer is: ${click}`);
  await send(tab, () => { type("¡Olé, señor! 漢字 🐱 €"); });
  must(await until(async () => (await watched()).text === "¡Olé, señor! 漢字 🐱 €"), `It has typed "${(await watched()).text}"`);
  await send(tab, () => send([4, 0x0d, 1], [4, 0x0d, 0]));
  await send(tab, () => type("two"));
  must(await until(async () => /€\r?\ntwo$/.test((await watched()).text)), `Enter makes a new line: ${JSON.stringify((await watched()).text)}`);
  // Shift and three times left, Ctrl+C, to the end, Ctrl+V. On a Mac, Ctrl arrives as Cmd.
  const press2 = (...codes) => codes.flatMap((code) => [[4, code, 1], [4, code, 0]]);
  // Twice, because the arrows of the first time must not spoil the second one.
  for (const times of [3, 4]) {
    await send(tab, (all) => send(...all), [[4, 0x10, 1], ...press2(0x25, 0x25, 0x25), [4, 0x10, 0], [4, 0x11, 1], ...press2(0x43), [4, 0x11, 0]]);
    await sleep(300);
    await send(tab, (all) => send(...all), [...press2(system.name === "Windows" ? 0x23 : 0x27), [4, 0x11, 1], ...press2(0x56), [4, 0x11, 0]]);
    must(await until(async () => (await watched()).text.split("two").length === times), `Copy and paste work with shortcuts: ${JSON.stringify((await watched()).text)}`);
  }
  await send(tab, () => send([3, 0, 0, 0x88, 0xff], [2, 1, 1], [2, 1, 0], [2, 2, 1], [2, 2, 0]));
  must(await until(async () => { const { log } = await watched(); return ["wheel -120", "down Right 333,222", "down Middle 333,222"].every((want) => log.some((line) => line.split(" ").slice(0, 2).join(" ") === want.split(" ").slice(0, 2).join(" "))); }), `Wheel, right and middle button arrive: ${(await watched()).log.slice(-14).join("; ")}`);

  // 4. The hand of the person wins.
  await send(tab, (screen, x, y) => send(to(screen, x, y), [4, 0x10, 1], [2, 0, 1]), screen, part(300, w), part(300, h));
  must(await until(async () => (await watched()).log.at(-1).startsWith("down Left")), "The helper holds a button and Shift");
  system.move(200, 200);
  must(await until(async () => (await news(tab)).at(-1)?.[0] === 2), "The person moves the mouse, and the helper hears it");
  must(await until(async () => { const { log } = await watched(); return log.includes("keyup ShiftKey") && log.includes("up Left", log.findLastIndex((line) => line.startsWith("down Left"))); }), "Everything was let go");
  await send(tab, (screen) => send(to(screen, 60000, 60000)), screen);
  await sleep(300);
  [x, y] = pointer();
  must(Math.abs(x - 200) < 2 && Math.abs(y - 200) < 2, `Meanwhile the helper can't move anything (${x}, ${y})`);
  must(await until(async () => (await news(tab)).at(-1)[0] === 3, 4000), "After two quiet seconds, the helper may go on");
  await send(tab, (screen, x, y) => send(to(screen, x, y)), screen, part(100, w), part(100, h));
  await sleep(300);
  [x, y] = pointer();
  must(x === 100 && y === 100, "And it works again");

  // 5. What it costs, and how it ends.
  must((await knock(request("https://bloodviewer.com", "127.0.0.1:47816"))) === "error", "A second page finds nobody");
  const cost = () => system.cost(app.pid);
  const [, , before] = cost();
  await sleep(10000);
  const [priv, set, after] = cost();
  say(`Memory: ${(priv / 1048576).toFixed(1)} MB of its own, ${(set / 1048576).toFixed(1)} MB with the shared parts of the system. Processor: ${after} ms so far, ${after - before} ms in 10 quiet seconds`);
  // A Mac counts whatever it happens to keep of its own libraries, 9 to 16 MB, so there only ours are measured.
  must((system.name === "Mac" ? priv : set) <= 15 * 1048576, "It needs less than 15 MB");
  must(after - before <= 100, "It costs nearly nothing while nobody moves the mouse");
  await send(tab, () => send([4, 0x10, 1]));
  must(await until(async () => (await watched()).log.at(-1) === "key ShiftKey"), "Shift is held");
  const receipts = (await heard(tab)).filter(([kind]) => kind === 7).reduce((all, [, count]) => all + count, 0);
  const wishes = await tab.evaluate(() => window.sent);
  must(receipts === wishes, `Every wish has its receipt: ${receipts} of ${wishes}`);
  await tab.close();
  must((await within(app.ended, 5000)) === 0, "When the page closes, the connector ends");
  must(await until(async () => (await watched()).log.at(-1) === "keyup ShiftKey"), "And lets go of Shift");

  if (asks) {
    // 6. The page leaves while the question is still open. The question goes with it.
    park();
    app = start(...BY_PAGE);
    await sleep(700);
    const gone = await open(ours);
    must(await title(gone, "asked"), "Our page is let in again");
    must(await until(() => asks.open() === 1), "The question is open");
    await gone.close();
    must((await within(app.ended, 5000)) === 0 && asks.open() === 0, "The page leaves, and the question disappears");

    // 7. Whoever doesn't wait for the answer is not our page.
    app = start(...BY_PAGE);
    await sleep(700);
    const hasty = await open(ours);
    must(await title(hasty, "asked"), "Our page is let in once more");
    await hasty.evaluate(() => send(to(0, 30000, 30000)));
    must((await within(app.ended, 5000)) === 0 && asks.open() === 0, "A wish before the answer ends it");
    [x, y] = pointer();
    must(x === 5 && y === 5, `The pointer hasn't moved (${x}, ${y})`);
    await hasty.close();
  }

  // 8. Silence.
  ({ app, tab } = await allowed());
  await tab.evaluate(() => { window.mute = true; });
  const since = Date.now();
  const end = await within(app.ended, 20000);
  const seconds = (Date.now() - since) / 1000;
  must(end === 0 && seconds > 7 && seconds < 12, `Without a word from the page, the connector ends after ${seconds.toFixed(1)} seconds`);
  must(await title(tab, "closed"), "The page notices it");
  await tab.close();

  // 9. Nonsense after the yes.
  park();
  ({ app, tab } = await allowed());
  await tab.evaluate(() => send([9], to(0, 30000, 30000)));
  must((await within(app.ended, 5000)) === 0, "An unknown message ends the session");
  [x, y] = pointer();
  must(x === 5 && y === 5, `What comes after it is ignored (${x}, ${y})`);
  await watcher.close();
} finally {
  await browser.close();
  server.close();
  for (const child of started) child.kill("SIGKILL");
}
