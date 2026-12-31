// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only
//
// The finished connector on a real Windows, with a real Edge, and somebody who presses "Yes".
//     node proof.mjs path\to\bloodviewer.exe cert.pem key.pem
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, rmSync, statSync } from "node:fs";
import https from "node:https";
import net from "node:net";
import puppeteer from "puppeteer-core";

const [exe, cert, key] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shell = (code) => execFileSync("pwsh", ["-NoProfile", "-Command", code], { encoding: "utf8" }).trim();
const say = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n\n"); };
const must = (ok, what) => { say(`${ok ? "✅" : "❌"} ${what}`); if (!ok) process.exitCode = 1; return ok; };

const USER32 = `Add-Type -Namespace W -Name U -MemberDefinition '
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern bool GetCursorPos(out System.Drawing.Point p);
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr h, uint m, IntPtr w, System.Text.StringBuilder s);
[DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
[DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
' -ReferencedAssemblies System.Drawing.Primitives,System.Runtime.InteropServices; [void][W.U]::SetProcessDPIAware();`;
const pointer = () => JSON.parse(shell(`${USER32} $p=[System.Drawing.Point]::Empty; [void][W.U]::GetCursorPos([ref]$p); "[$($p.X),$($p.Y),$([W.U]::GetSystemMetrics(0)),$([W.U]::GetSystemMetrics(1))]"`));
const park = () => shell(`${USER32} [void][W.U]::SetCursorPos(5,5)`);
const WINDOW = `$h=[IntPtr]::Zero; for($i=0;$i -lt 60 -and $h -eq [IntPtr]::Zero;$i++){ $h=[W.U]::FindWindowW('#32770','BloodViewer'); Start-Sleep -Milliseconds 100 };`;
const press = (button) => shell(`${USER32} ${WINDOW} if($h -eq [IntPtr]::Zero){'none'}else{ [void][W.U]::PostMessageW($h,0x111,[IntPtr]${button},[IntPtr]0); 'pressed' }`);
/** What our window says at the moment. 0xffff is the number that Windows gives to the text of such a window. */
const words = () => shell(`${USER32} [Console]::OutputEncoding=[Text.Encoding]::UTF8; ${WINDOW} $s=New-Object Text.StringBuilder 2000; [void][W.U]::SendMessageW([W.U]::GetDlgItem($h,0xffff),0x0d,[IntPtr]2000,$s); $s.ToString()`);
const windows = () => Number(shell(`${USER32} if([W.U]::FindWindowW('#32770','BloodViewer') -eq [IntPtr]::Zero){0}else{1}`));
const YES = 6, NO = 7;

/** With "--from-page", as an installed program that a page has opened. Without it, as somebody who opens it by hand. */
function start(...words) {
  const child = spawn(exe, words, { stdio: "ignore" });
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
const request = (origin, host) => `GET /1 HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${origin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`;

const size = statSync(exe).size;
say(`**Size of the connector: ${(size / 1024).toFixed(0)} KB (${size} bytes)**`);
must(size <= 1024 * 1024, "It is smaller than 1 MB");

// Our page, under its real address. Only this browser is told that the address is on this PC.
const page = readFileSync(new URL("page.html", import.meta.url));
const server = https.createServer({ cert: readFileSync(cert), key: readFileSync(key) }, (_, res) => res.setHeader("content-type", "text/html").end(page)).listen(8443);
const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: true,
  args: ["--host-resolver-rules=MAP bloodviewer.pages.dev 127.0.0.1:8443,MAP evil.example 127.0.0.1:8443", "--ignore-certificate-errors", "--no-first-run"],
});
say(`Browser: ${await browser.version()}`);
const open = async (address) => { const tab = await browser.newPage(); await tab.goto(address); return tab; };
const title = async (tab, wanted) => { for (let i = 0; i < 100; i++) { if ((await tab.title()) === wanted) return true; await sleep(100); } return false; };

try {
  const ours = "https://bloodviewer.pages.dev/";
  const allowed = async () => {
    const app = start();
    await sleep(700);
    const tab = await open(ours);
    must(await title(tab, "allowed"), "Whoever opens it by hand has said yes");
    must(windows() === 0, "There is no window at all");
    return { app, tab };
  };
  const heard = (tab) => tab.evaluate(() => window.heard);
  const send = (tab, work, ...more) => tab.evaluate(work, ...more);
  const until = async (test, ms = 5000) => { for (let i = 0; i * 100 < ms; i++) { const it = await test(); if (it) return it; await sleep(100); } return null; };

  // 1. Strangers.
  park();
  let app = start();
  await sleep(1000);
  must((await knock(request("https://evil.example", "127.0.0.1:47816"))).startsWith("HTTP/1.1 403"), "Another site is refused");
  must((await knock(request("https://bloodviewer.pages.dev", "evil.example:47816"))).startsWith("HTTP/1.1 403"), "Our address with a wrong host is refused");
  must(!(await knock("x".repeat(9000))).includes("101"), "A flood is refused");
  must(await title(await open("https://evil.example/"), "refused"), "Another site in a real browser is refused");

  // 2. Nobody came for a while, so it says what it is. Then our page comes, and the person says no. A page has opened
  // this one, so it asks.
  app.kill();
  await app.ended;
  app = start("--from-page");
  await sleep(4000);
  must(words().startsWith("BloodViewer is ready."), "Without a page, the program says what it is for");
  const no = await open(ours);
  must(await title(no, "asked"), "Our page reaches the connector from a real browser");
  must(await until(() => words().startsWith("Let your helper click and type")), "The question takes the place of the first window");
  must(press(NO) === "pressed", "The person is asked");
  must((await within(app.ended, 5000)) === 0, "After a No, the connector ends");
  let [x, y] = pointer();
  must(x === 5 && y === 5, `The pointer hasn't moved (${x}, ${y})`);
  await no.close();
  app = start("--from-page");
  await sleep(700);
  const yes = await open(ours);
  must(await title(yes, "asked"), "It asks again next time");
  must(press(YES) === "pressed", "The person says yes");
  must(await title(yes, "allowed"), "The page hears that it may go on");
  await yes.close();
  must((await within(app.ended, 5000)) === 0, "And it ends with the page");

  // 3. The person says yes. A window writes down everything that arrives.
  const file = `${process.env.RUNNER_TEMP ?? process.env.TEMP}\\watched.json`;
  rmSync(file, { force: true });
  const watcher = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", new URL("watcher.ps1", import.meta.url).pathname.slice(1), file], { stdio: "inherit" });
  const watched = () => { try { return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")); } catch { return { log: [], text: "" }; } };
  must(await until(() => existsSync(file), 20000), "The watching window is there");
  let tab;
  ({ app, tab } = await allowed());
  const [, , w, h] = pointer();
  const [hello] = await heard(tab);
  must(hello[0] === 1 && hello.length === 6 && hello[2] + 256 * hello[3] === w && hello[4] + 256 * hello[5] === h, `It knows the screen: ${w} × ${h}, number ${hello[1]}`);
  const screen = hello[1];
  const part = (at, size) => Math.round((at * 65535) / (size - 1));

  await send(tab, async (screen) => { for (let i = 0; i <= 200; i++) { send(to(screen, i * 160, i * 80)); await new Promise((r) => setTimeout(r, 5)); } }, screen);
  for (const [px, py] of [[0, 0], [w - 1, h - 1], [w - 1, 0], [333, 222]]) {
    await send(tab, (screen, x, y) => send(to(screen, x, y)), screen, part(px, w), part(py, h));
    await sleep(300);
    [x, y] = pointer();
    must(x === px && y === py, `The pointer is at exactly ${px}, ${py} (${x}, ${y})`);
  }
  must((await heard(tab)).length === 1, "Its own movements are never taken for the hand of the person");

  await send(tab, (screen) => send([2, 0, 1], [2, 0, 0]), screen);
  const click = await until(() => watched().log.find((line) => line.startsWith("down Left")));
  must(click === "down Left 333,222" || click === "down Left 332,221" || click === "down Left 331,220", `A click lands where the pointer is: ${click}`);
  await send(tab, () => { type("¡Olé, señor! 漢字 🐱 €"); });
  must(await until(() => watched().text === "¡Olé, señor! 漢字 🐱 €"), `It has typed "${watched().text}"`);
  await send(tab, () => send([4, 0x0d, 1], [4, 0x0d, 0]));
  await send(tab, () => type("two"));
  must(await until(() => watched().text.endsWith("€\r\ntwo")), "Enter makes a new line");
  // Shift+Home, Ctrl+C, End, Ctrl+V
  const press2 = (...codes) => codes.flatMap((code) => [[4, code, 1], [4, code, 0]]);
  await send(tab, (all) => send(...all), [[4, 0x10, 1], ...press2(0x24), [4, 0x10, 0], [4, 0x11, 1], ...press2(0x43), [4, 0x11, 0], ...press2(0x23), [4, 0x11, 1], ...press2(0x56), [4, 0x11, 0]]);
  must(await until(() => watched().text.split("two").length === 3), "Copy and paste work with shortcuts");
  await send(tab, () => send([3, 0, 0, 0x88, 0xff], [2, 1, 1], [2, 1, 0], [2, 2, 1], [2, 2, 0]));
  must(await until(() => ["wheel -120", "down Right 333,222", "down Middle 333,222"].every((want) => watched().log.some((line) => line.split(" ").slice(0, 2).join(" ") === want.split(" ").slice(0, 2).join(" ")))), "Wheel, right and middle button arrive");

  // 4. The hand of the person wins.
  await send(tab, (screen, x, y) => send(to(screen, x, y), [4, 0x10, 1], [2, 0, 1]), screen, part(300, w), part(300, h));
  must(await until(() => watched().log.at(-1).startsWith("down Left")), "The helper holds a button and Shift");
  shell(`${USER32} [void][W.U]::SetCursorPos(200,200)`);
  must(await until(async () => (await heard(tab)).at(-1)[0] === 2), "The person moves the mouse, and the helper hears it");
  must(await until(() => watched().log.includes("keyup ShiftKey") && watched().log.at(-1) !== "down Left"), "Everything was let go");
  await send(tab, (screen) => send(to(screen, 60000, 60000)), screen);
  await sleep(300);
  [x, y] = pointer();
  must(x === 200 && y === 200, "Meanwhile the helper can't move anything");
  must(await until(async () => (await heard(tab)).at(-1)[0] === 3, 4000), "After two quiet seconds, the helper may go on");
  await send(tab, (screen, x, y) => send(to(screen, x, y)), screen, part(100, w), part(100, h));
  await sleep(300);
  [x, y] = pointer();
  must(x === 100 && y === 100, "And it works again");

  // 5. What it costs, and how it ends.
  must((await knock(request("https://bloodviewer.pages.dev", "127.0.0.1:47816"))) === "error", "A second page finds nobody");
  const cost = () => JSON.parse(shell(`$p=Get-Process -Id ${app.pid}; "[$($p.PrivateMemorySize64),$($p.WorkingSet64),$([int]$p.TotalProcessorTime.TotalMilliseconds)]"`));
  const [, , before] = cost();
  await sleep(10000);
  const [priv, set, after] = cost();
  say(`Memory: ${(priv / 1048576).toFixed(1)} MB of its own, ${(set / 1048576).toFixed(1)} MB with the shared parts of Windows. Processor: ${after} ms so far, ${after - before} ms in 10 quiet seconds`);
  must(set <= 15 * 1048576, "It needs less than 15 MB");
  must(after - before <= 100, "It costs nearly nothing while nobody moves the mouse");
  await send(tab, () => send([4, 0x10, 1]));
  must(await until(() => watched().log.at(-1) === "key ShiftKey"), "Shift is held");
  await tab.close();
  must((await within(app.ended, 5000)) === 0, "When the page closes, the connector ends");
  must(await until(() => watched().log.at(-1) === "keyup ShiftKey"), "And lets go of Shift");

  // 6. The page leaves while the question is still open. The question goes with it.
  park();
  app = start("--from-page");
  await sleep(700);
  const gone = await open(ours);
  must(await title(gone, "asked"), "Our page is let in again");
  must(await until(() => windows() === 1), "The question is open");
  await gone.close();
  must((await within(app.ended, 5000)) === 0 && windows() === 0, "The page leaves, and the question disappears");

  // 7. Whoever doesn't wait for the answer is not our page.
  app = start("--from-page");
  await sleep(700);
  const hasty = await open(ours);
  must(await title(hasty, "asked"), "Our page is let in once more");
  await hasty.evaluate(() => send(to(0, 30000, 30000)));
  must((await within(app.ended, 5000)) === 0 && windows() === 0, "A wish before the answer ends it");
  [x, y] = pointer();
  must(x === 5 && y === 5, `The pointer hasn't moved (${x}, ${y})`);
  await hasty.close();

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
  watcher.kill();
} finally {
  await browser.close();
  server.close();
  try { execFileSync("taskkill", ["/F", "/IM", exe.split(/[\\/]/).pop()], { stdio: "ignore" }); } catch {}
}
