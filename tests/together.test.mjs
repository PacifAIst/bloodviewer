// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Everything at once, on a real Windows: the page, its real address, the real screen, the real program, and a helper
// with a phone who writes into Notepad.
//     PROGRAM=path\to\bloodviewer.exe CHANNEL=msedge node --test together.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { flowing, person, PHONE, reachPrograms, share, traffic, until } from "./browser.mjs";
import { secure, serve } from "./server.mjs";

const ADDRESS = "https://bloodviewer.com/";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shell = (code) => execFileSync("pwsh", ["-NoProfile", "-Command", `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${code}`], { encoding: "utf8" }).trim();
const eventually = async (check, what, ms = 15_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
    const it = await check();
    if (it) return it;
  }
  assert.fail(what);
};

const USER32 = `Add-Type -Namespace W -Name U -MemberDefinition '
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern bool GetCursorPos(out System.Drawing.Point p);
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, System.Text.StringBuilder s, int n);
' -ReferencedAssemblies System.Drawing.Primitives,System.Runtime.InteropServices; [void][W.U]::SetProcessDPIAware();`;
const pointer = () => JSON.parse(shell(`${USER32} $p=[System.Drawing.Point]::Empty; [void][W.U]::GetCursorPos([ref]$p); "[$($p.X),$($p.Y),$([W.U]::GetSystemMetrics(0)),$([W.U]::GetSystemMetrics(1))]"`));
const inFront = () => shell(`${USER32} $s=New-Object Text.StringBuilder 300; [void][W.U]::GetWindowTextW([W.U]::GetForegroundWindow(),$s,300); $s.ToString()`);
const clipboard = () => shell("Get-Clipboard -Raw");

let server, theirs, mine;
before(async () => {
  server = await serve({ https: secure("DNS:bloodviewer.com") });
  const at = `127.0.0.1:${new URL(server.url).port}`;
  const args = [`--host-resolver-rules=MAP bloodviewer.com ${at}`, "--ignore-certificate-errors", "--no-first-run"];
  const channel = process.env.CHANNEL ?? "msedge";
  // For the browser of the person, the page comes from the internet, as it does in real life.
  theirs = await chromium.launch({
    channel,
    headless: false,
    args: [...args, `--ip-address-space-overrides=${at}=public`, "--auto-select-desktop-capture-source=Entire screen", "--window-position=0,0"],
  });
  mine = await chromium.launch({ channel, args });
  console.log(`# ${channel} ${theirs.version()}`);
});
after(async () => {
  await theirs?.close();
  await mine?.close();
  await server?.stop();
  for (const name of ["notepad.exe", "bloodviewer.exe"]) {
    try {
      execFileSync("taskkill", ["/F", "/IM", name], { stdio: "ignore" });
    } catch {}
  }
});

test("a helper with a phone opens Notepad on a Windows PC, and writes into it", async () => {
  const helper = await person(mine, ADDRESS, { size: PHONE });
  await until(helper, "home");
  const { person: other } = await share(helper, (link) => person(theirs, link, { size: { width: 900, height: 620 } }));
  const [track] = await other.evaluate(() => window.seen.screens.map((track) => ({ label: track.label, ...track.getSettings() })));
  const { size } = await traffic(helper);
  console.log(`# The screen: "${track.label}", ${track.width} × ${track.height}, ${track.displaySurface}. The helper gets ${size.join(" × ")}`);
  assert.equal(track.displaySurface, "monitor");

  // The person allows it on the page and in the browser, and opens the program. That's all.
  // They are doing something else, so the small window has to bring them back to the question.
  spawn("notepad.exe", { stdio: "ignore", detached: true }).unref();
  await eventually(() => /notepad/i.test(inFront()), "something else in front");
  await helper.click("#may-i");
  const small = await eventually(() => other.context().pages().find((page) => page !== other), "the small window");
  await small.click("[data-do=front]");
  await eventually(() => /asks something/.test(inFront()), `the question, not "${inFront()}"`);
  execFileSync("taskkill", ["/F", "/IM", "notepad.exe"], { stdio: "ignore" });
  await other.click("[data-when=asked] [data-do=allow]");
  await other.waitForFunction(() => /reach the program|Looking for/.test(document.querySelector("#clicks-status").textContent));
  await reachPrograms(other);
  const program = spawn(process.env.PROGRAM, { stdio: "ignore" });
  const ended = new Promise((resolve) => program.on("exit", resolve));
  await helper.waitForSelector("#watch[data-clicks]");
  assert.equal(shell(`${USER32} [W.U]::FindWindowW('#32770','BloodViewer') -eq [IntPtr]::Zero`), "True", "it has no window");
  assert.equal(await other.textContent("#sharing-title"), "Your helper can click and type");

  // A tap on the picture is a click at the same place of the screen. These two are on the drawing of the page, where
  // there is nothing to press. In the middle is "Pause", as the first runs have shown.
  const box = await helper.evaluate(() => {
    const video = document.querySelector("#screen");
    const { x, y, width, height } = video.getBoundingClientRect();
    const scale = Math.min(width / video.videoWidth, height / video.videoHeight);
    const [wide, high] = [video.videoWidth * scale, video.videoHeight * scale];
    return { x: x + (width - wide) / 2, y: y + (height - high) / 2, width: wide, height: high };
  });
  const places = [];
  const tap = (x, y) => helper.touchscreen.tap(box.x + x * box.width, box.y + y * box.height);
  for (const [partX, partY] of [[0.2, 0.3], [0.44, 0.33]]) {
    await tap(partX, partY);
    const start = Date.now();
    let place;
    // One pixel of the phone is several of the screen.
    const there = () => {
      const [x, y, width, height] = (place = pointer());
      const most = (2 * width) / box.width;
      return Math.abs(x - partX * width) <= most && Math.abs(y - partY * height) <= most;
    };
    await eventually(there, "", 6_000).catch(async () => {
      const words = await Promise.all([helper.textContent("#watch-status"), other.textContent("#sharing-title"), other.evaluate(() => document.body.dataset.clicks)]);
      assert.fail(`${partX}, ${partY}: ${place} after ${Date.now() - start} ms. They say: ${words.join(" | ")}`);
    });
    places.push(place.slice(0, 2));
  }
  console.log(`# Two taps, two places: ${places.join(" and ")}`);

  // The Windows key opens the start menu. Its search is asleep on these computers, so Notepad comes another way.
  const before = inFront();
  await helper.click("[data-key=Meta]");
  await eventually(() => inFront() !== before, `the start menu instead of "${before}"`);
  console.log(`# After the Windows key: "${inFront()}"`);
  await helper.click("[data-key=Escape]");
  await sleep(1_000);
  shell("(New-Object -ComObject Shell.Application).FileRun()");
  await eventually(() => /^run$/i.test(inFront()), `the window "Run", not "${inFront()}"`);
  await helper.click("#keyboard-button");
  await helper.keyboard.type("notepad", { delay: 60 });
  await sleep(500);
  await helper.keyboard.press("Enter");
  await eventually(() => /notepad/i.test(inFront()), `Notepad is open, not "${inFront()}"`, 30_000);
  await sleep(1_500);
  await helper.keyboard.insertText("¡Olé, señor!");
  await helper.keyboard.press("Enter");
  await helper.keyboard.type("Second line");
  await sleep(1_000);
  shell("Set-Clipboard 'nothing'");
  // The keys of the bar, together with a letter of the phone.
  for (const letter of ["a", "c"]) {
    await helper.click("[data-key=Control]");
    await helper.keyboard.insertText(letter);
    await sleep(700);
  }
  const text = clipboard().replace(/\r\n?/g, "\n").trim();
  console.log(`# In Notepad: ${JSON.stringify(text)}`);
  assert.equal(text, "¡Olé, señor!\nSecond line");
  await flowing(helper);

  // Pause, and nothing arrives any more.
  await other.evaluate(() => document.querySelector("section:not([hidden]) [data-do=pause]").click());
  await helper.waitForSelector("#watch[data-paused]");
  const still = pointer();
  await tap(0.8, 0.8);
  await sleep(700);
  assert.deepEqual(pointer(), still);
  await other.evaluate(() => document.querySelector("section:not([hidden]) [data-do=pause]").click());
  await helper.waitForSelector("#watch:not([data-paused])");

  // Only looking for a while, and then one yes is enough.
  await helper.click("#enough");
  await other.waitForSelector("[data-when=off]:not([hidden])");
  await helper.click("#may-i");
  await other.waitForSelector("[data-when=asked]:not([hidden])");
  // A "yes" that has just appeared doesn't work yet.
  await other.waitForSelector("[data-when=asked] [data-do=allow]:enabled");
  await other.evaluate(() => document.querySelector("[data-when=asked] [data-do=allow]").click());
  await helper.waitForSelector("#watch[data-clicks]");

  // Stop, and the program is gone by itself.
  await other.evaluate(() => document.querySelector("section:not([hidden]) [data-do=stop]").click());
  await until(helper, "over");
  assert.equal(await Promise.race([ended, sleep(5_000).then(() => "still there")]), 0);
});
