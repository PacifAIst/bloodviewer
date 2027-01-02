// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only
//
// What the tests do to each system as its owner: looking where the pointer is, moving it at once or slowly like a hand,
// pressing a button of our window, and a window that writes down what the mouse and the keyboard do to it.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import puppeteer from "puppeteer-core";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (what, ...words) => execFileSync(what, words, { encoding: "utf8" }).trim();

/** Starts a program that is the hand of the person for two seconds. Resolves when it begins, and says so with "go". */
const hand = (what, ...words) => new Promise((resolve, reject) => {
  const child = spawn(what, words, { stdio: ["ignore", "pipe", "inherit"] });
  const over = new Promise((done) => child.once("exit", done));
  child.stdout.once("data", () => resolve({ over }));
  child.once("error", reject);
});

/** A page in a real browser window that is on top of everything. On a Mac, a kiosk would swallow the right button. For systems whose own windows are harder to write. */
async function watchInBrowser(executablePath) {
  const browser = await puppeteer.launch({
    executablePath, headless: false, defaultViewport: null, ignoreDefaultArgs: ["--enable-automation"],
    args: [...(process.platform === "darwin" ? ["--window-size=1024,760"] : ["--kiosk"]), "--no-first-run", "--no-default-browser-check", "--window-position=0,0", ...(process.getuid?.() === 0 ? ["--no-sandbox"] : [])],
  });
  const [page] = await browser.pages();
  await page.goto(new URL("watcher.html", import.meta.url).href);
  await page.bringToFront();
  await page.waitForFunction(() => document.hasFocus() && innerHeight > 500);
  await sleep(1500);
  return { look: () => page.evaluate(() => ({ log: window.log, text: document.querySelector("textarea").value })), close: () => browser.close() };
}

function windows() {
  const shell = (code) => run("pwsh", "-NoProfile", "-Command", code);
  const USER32 = `Add-Type -Namespace W -Name U -MemberDefinition '
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out System.Drawing.Point p);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr h, uint m, IntPtr w, System.Text.StringBuilder s);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string t);
  [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
  ' -ReferencedAssemblies System.Drawing.Primitives,System.Runtime.InteropServices; [void][W.U]::SetThreadDpiAwarenessContext([IntPtr](-4));`;
  const pointer = () => JSON.parse(shell(`${USER32} $p=[System.Drawing.Point]::Empty; [void][W.U]::GetCursorPos([ref]$p); "[$($p.X),$($p.Y),$([W.U]::GetSystemMetrics(0)),$([W.U]::GetSystemMetrics(1))]"`));
  const park = () => shell(`${USER32} [void][W.U]::SetCursorPos(5,5)`);
  const WINDOW = `$h=[IntPtr]::Zero; for($i=0;$i -lt 60 -and $h -eq [IntPtr]::Zero;$i++){ $h=[W.U]::FindWindowW('#32770','BloodViewer'); Start-Sleep -Milliseconds 100 };`;
  const press = (button) => shell(`${USER32} ${WINDOW} if($h -eq [IntPtr]::Zero){'none'}else{ [void][W.U]::PostMessageW($h,0x111,[IntPtr]${button},[IntPtr]0); 'pressed' }`);
  /** What our window says at the moment. 0xffff is the number that Windows gives to the text of such a window. */
  const words = () => shell(`${USER32} [Console]::OutputEncoding=[Text.Encoding]::UTF8; ${WINDOW} $s=New-Object Text.StringBuilder 2000; [void][W.U]::SendMessageW([W.U]::GetDlgItem($h,0xffff),0x0d,[IntPtr]2000,$s); $s.ToString()`);
  const open = () => Number(shell(`${USER32} if([W.U]::FindWindowW('#32770','BloodViewer') -eq [IntPtr]::Zero){0}else{1}`));
  return {
    name: "Windows", number: 0, pointer, scales: [125, 150, 175, 100],
    scale: (percent) => run("pwsh", "-NoProfile", "-File", new URL("scale.ps1", import.meta.url).pathname.slice(1), "-Percent", percent),
    move: (x, y) => shell(`${USER32} [void][W.U]::SetCursorPos(${x},${y})`),
    hand: (speed) => hand("pwsh", "-NoProfile", "-Command", `${USER32} $t=[Diagnostics.Stopwatch]::StartNew(); $done=0; "go"; while($t.Elapsed.TotalSeconds -lt 2){ $want=[int]($t.Elapsed.TotalSeconds*${speed}); if($want -gt $done){ [W.U]::mouse_event(1,$want-$done,0,0,[UIntPtr]::Zero); $done=$want }; Start-Sleep -Milliseconds 4 }`),
    browser: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    asks: { yes: () => press(6) === "pressed", no: () => press(7) === "pressed", words, open },
    cost: (pid) => JSON.parse(shell(`$p=Get-Process -Id ${pid}; "[$($p.PrivateMemorySize64),$($p.WorkingSet64),$([int]$p.TotalProcessorTime.TotalMilliseconds)]"`)),
    async watch() {
      const file = `${process.env.RUNNER_TEMP ?? process.env.TEMP}\\watched.json`;
      rmSync(file, { force: true });
      const watcher = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", new URL("watcher.ps1", import.meta.url).pathname.slice(1), file], { stdio: "inherit" });
      for (let i = 0; i < 200 && !existsSync(file); i++) await sleep(100);
      return {
        look: () => { try { return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")); } catch { return { log: [], text: "" }; } },
        close: () => watcher.kill(),
      };
    },
  };
}

function linux() {
  const browser = "/usr/bin/google-chrome";
  const pointer = () => {
    const at = run("xdotool", "getmouselocation").match(/x:(\d+) y:(\d+)/);
    return [Number(at[1]), Number(at[2]), ...run("xdotool", "getdisplaygeometry").split(" ").map(Number)];
  };
  return {
    name: "Linux", number: 2, pointer, move: (x, y) => run("xdotool", "mousemove", x, y), browser, watch: () => watchInBrowser(browser),
    hand: (speed) => hand("sh", "-c", `echo go; exec xdotool ${"mousemove_relative 1 0 sleep $1 ".repeat(2 * speed)}`, "hand", String(1 / speed)),
    cost(pid) {
      const pages = Object.fromEntries([...readFileSync(`/proc/${pid}/smaps_rollup`, "utf8").matchAll(/^(\w+):\s+(\d+) kB/gm)].map(([, name, size]) => [name, size * 1024]));
      const times = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" ");
      return [pages.Private_Dirty + pages.Private_Clean, pages.Rss, (Number(times[11]) + Number(times[12])) * 10];
    },
  };
}

function mac() {
  const browser = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const script = (code) => run("osascript", "-l", "JavaScript", "-e", `ObjC.import("CoreGraphics"); ${code}`);
  // The windows that the system shows for us. `here` is the one that asks or tells.
  const WINDOW = `const found = Application("System Events").processes.whose({ name: "UserNotificationCenter" }); const windows = () => found.length ? found[0].windows() : []; let here; for (let i = 0; i < 60 && !(here = windows()[0]); i++) delay(0.1);`;
  const press = (name) => script(`${WINDOW} here ? (here.buttons.byName("${name}").click(), "pressed") : "none"`) === "pressed";
  return {
    name: "Mac", number: 1, browser, watch: () => watchInBrowser(browser),
    asks: {
      always: true,
      yes: () => press("Yes"),
      no: () => press("No"),
      words: () => script(`${WINDOW} here ? here.staticTexts().map((text) => text.value()).find((text) => text !== "BloodViewer") : ""`),
      open: () => Number(script(`const found = Application("System Events").processes.whose({ name: "UserNotificationCenter" }); found.length ? found[0].windows().length : 0`)),
    },
    hand: (speed) => hand("osascript", "-l", "JavaScript", "-e", `ObjC.import("CoreGraphics"); ObjC.import("Foundation"); const now = () => $.NSProcessInfo.processInfo.systemUptime; $.NSFileHandle.fileHandleWithStandardOutput.writeData($("go").dataUsingEncoding(4)); const start = now(); let done = 0; while (now() < start + 2) { const want = Math.floor((now() - start) * ${speed}); if (want > done) { const p = $.CGEventGetLocation($.CGEventCreate($())); $.CGEventPost(0, $.CGEventCreateMouseEvent($(), 5, $.CGPointMake(p.x + want - done, p.y), 0)); done = want; } delay(0.004); } ""`),
    pointer: () => JSON.parse(script(`const p = $.CGEventGetLocation($.CGEventCreate($())); const s = $.CGDisplayBounds($.CGMainDisplayID()).size; JSON.stringify([Math.round(p.x), Math.round(p.y), s.width, s.height])`)),
    move: (x, y) => script(`$.CGWarpMouseCursorPosition($.CGPointMake(${x}, ${y})); ""`),
    cost(pid) {
      const [size, time] = run("ps", "-o", "rss=,cputime=", "-p", pid).split(/\s+/);
      const own = run("footprint", "-p", pid).match(/Footprint: ([\d.]+) (KB|MB)/);
      const [minutes, seconds] = time.split(":").map(Number);
      return [own[1] * (own[2] === "MB" ? 1048576 : 1024), size * 1024, (minutes * 60 + seconds) * 1000];
    },
  };
}

export const system = { win32: windows, linux, darwin: mac }[process.platform]();
