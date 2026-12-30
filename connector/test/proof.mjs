// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only
//
// Step 0 on a real Windows: the finished connector, a real Edge, and somebody who presses "Yes".
//     node proof.mjs path\to\bloodviewer.exe cert.pem key.pem
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, readFileSync, statSync } from "node:fs";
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
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
[DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
' -ReferencedAssemblies System.Drawing.Primitives,System.Runtime.InteropServices; [void][W.U]::SetProcessDPIAware();`;
const pointer = () => JSON.parse(shell(`${USER32} $p=[System.Drawing.Point]::Empty; [void][W.U]::GetCursorPos([ref]$p); "[$($p.X),$($p.Y),$([W.U]::GetSystemMetrics(0)),$([W.U]::GetSystemMetrics(1))]"`));
const park = () => shell(`${USER32} [void][W.U]::SetCursorPos(5,5)`);
const press = (button) => shell(`${USER32} $h=[IntPtr]::Zero; for($i=0;$i -lt 50 -and $h -eq [IntPtr]::Zero;$i++){ $h=[W.U]::FindWindowW('#32770','BloodViewer'); Start-Sleep -Milliseconds 100 }; if($h -eq [IntPtr]::Zero){'none'}else{ [void][W.U]::PostMessageW($h,0x111,[IntPtr]${button},[IntPtr]0); 'pressed' }`);
const YES = 6, NO = 7;

function start() {
  const child = spawn(exe, { stdio: "ignore" });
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
  // 1. Strangers.
  park();
  let app = start();
  await sleep(1000);
  must((await knock(request("https://evil.example", "127.0.0.1:47816"))).startsWith("HTTP/1.1 403"), "Another site is refused");
  must((await knock(request("https://bloodviewer.pages.dev", "evil.example:47816"))).startsWith("HTTP/1.1 403"), "Our address with a wrong host is refused");
  must(!(await knock("x".repeat(9000))).includes("101"), "A flood is refused");
  must(await title(await open("https://evil.example/"), "refused"), "Another site in a real browser is refused");

  // 2. Our page, but the person says no.
  const no = await open("https://bloodviewer.pages.dev/");
  must(await title(no, "asked"), "Our page reaches the connector from a real browser");
  must(press(NO) === "pressed", "The person is asked");
  must((await within(app.ended, 5000)) === 0, "After a No, the connector ends");
  let [x, y] = pointer();
  must(x === 5 && y === 5, `The pointer hasn't moved (${x}, ${y})`);
  await no.close();

  // 3. The person says yes.
  app = start();
  await sleep(1000);
  const yes = await open("https://bloodviewer.pages.dev/");
  must(await title(yes, "asked"), "Our page is let in");
  press(YES);
  must(await title(yes, "moved"), "The page has sent its movements");
  await sleep(500);
  const [px, py, w, h] = pointer();
  must(Math.abs(px - w / 4) <= 2 && Math.abs(py - (h * 3) / 4) <= 2, `**The Blood connector moved the mouse** to (${px}, ${py}) on a screen of ${w} × ${h}`);
  must((await knock(request("https://bloodviewer.pages.dev", "127.0.0.1:47816"))) === "error", "A second page finds nobody");
  const [priv, set, cpu] = JSON.parse(shell(`$p=Get-Process -Id ${app.pid}; "[$($p.PrivateMemorySize64),$($p.WorkingSet64),$([int]$p.TotalProcessorTime.TotalMilliseconds)]"`));
  say(`Memory: ${(priv / 1048576).toFixed(1)} MB of its own, ${(set / 1048576).toFixed(1)} MB with the shared parts of Windows. Processor time so far: ${cpu} ms`);
  must(set <= 15 * 1048576, "It needs less than 15 MB");
  await yes.close();
  must((await within(app.ended, 5000)) === 0, "When the page closes, the connector ends");

  // 4. The page leaves while the question is still open, and only then somebody presses Yes.
  park();
  app = start();
  await sleep(1000);
  const gone = await open("https://bloodviewer.pages.dev/");
  must(await title(gone, "asked"), "Our page is let in again");
  await gone.close();
  await sleep(500);
  must(press(YES) === "pressed", "The person says yes too late");
  must((await within(app.ended, 5000)) !== "too late", "The connector ends, because nobody is there any more");
  [x, y] = pointer();
  must(x === 5 && y === 5, `The pointer hasn't moved (${x}, ${y})`);

  // 5. Silence. Raw, because a browser that lives always says something.
  app = start();
  await sleep(1000);
  const quiet = net.connect(47816, "127.0.0.1");
  quiet.on("error", () => {});
  const heard = new Promise((r) => quiet.once("data", (d) => r(d.toString("latin1"))));
  quiet.write(request("https://bloodviewer.pages.dev", "127.0.0.1:47816"));
  must(String(await within(heard, 3000)).startsWith("HTTP/1.1 101"), "The silent page is let in");
  must(press(YES) === "pressed", "The person says yes");
  const since = Date.now();
  const end = await within(app.ended, 20000);
  const seconds = (Date.now() - since) / 1000;
  must(end === 0 && seconds > 7 && seconds < 12, `Without a word from the page, the connector ends after ${seconds.toFixed(1)} seconds`);

  // 6. Nonsense after the yes.
  park();
  app = start();
  await sleep(1000);
  const odd = net.connect(47816, "127.0.0.1");
  odd.on("error", () => {});
  const hello = new Promise((r) => odd.once("data", r));
  odd.write(request("https://bloodviewer.pages.dev", "127.0.0.1:47816"));
  await within(hello, 3000);
  press(YES);
  odd.write(Buffer.from([0x82, 0x81, 0, 0, 0, 0, 9])); // a message that doesn't exist
  odd.write(Buffer.from([0x82, 0x85, 0, 0, 0, 0, 1, 0, 128, 0, 128])); // and then a real one
  must((await within(app.ended, 5000)) === 0, "An unknown message ends the session");
  [x, y] = pointer();
  must(x === 5 && y === 5, `What comes after it is ignored (${x}, ${y})`);
} finally {
  await browser.close();
  server.close();
  try { execFileSync("taskkill", ["/F", "/IM", exe.split(/[\\/]/).pop()], { stdio: "ignore" }); } catch {}
}
