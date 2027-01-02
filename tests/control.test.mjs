// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Clicking and typing on another computer, up to the small program that would do it.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { flowing, isFirefox, launch, leave, person, PHONE, reachPrograms, share, spy, stage, until } from "./browser.mjs";
import { program } from "./program.mjs";
import { serve } from "./server.mjs";

let server, browser, app;
const pages = [];
before(async () => {
  server = await serve();
  browser = await launch();
});
afterEach(async () => {
  await Promise.all(pages.splice(0).map(leave));
  await app?.stop();
  app = null;
});
after(async () => {
  await browser.close();
  await server.stop();
});

/** What the computer of the person tells about itself. These tests run on several systems. */
const system = (platform) => [
  spy,
  // Where a program from the Store would open. A Linux that only pretends to be Windows would ask about it in a window
  // that nobody can close. On a real Windows, together.test.mjs tries it.
  () => {
    window.opened = [];
    Object.defineProperty(HTMLIFrameElement.prototype, "src", { set: (address) => window.opened.push(address) });
  },
  `Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => ({ platform: "${platform}" }), configurable: true })`,
];
const windows = system("Windows");

async function open(link = server.url, { before = [spy], ...more } = {}) {
  const page = await person(browser, link, { ...more, before });
  pages.push(page);
  return page;
}

/** The helper sees the screen of somebody with Windows. */
async function session(more) {
  const helper = await open(undefined, more);
  await until(helper, "home");
  const { person: other } = await share(helper, (link) => open(link, { before: windows }));
  return { helper, other };
}

/** And may click there, too. */
async function clicking({ screens, its, pause, ...more } = {}) {
  const both = await session(more);
  await both.helper.click("#may-i");
  await both.other.click("[data-when=asked] [data-do=allow]");
  app = await program({ screens, system: its, pause });
  await app.met;
  await both.other.waitForFunction(() => /Press “Yes”/.test(document.querySelector("#clicks-status").textContent));
  app.yes();
  await both.helper.waitForSelector("#watch[data-clicks]");
  app.forget();
  return both;
}

const eventually = async (check, what) => {
  for (let tries = 0; tries < 100; tries++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`${what}: ${JSON.stringify(app?.heard)}`);
};
const heard = (...wanted) =>
  eventually(() => {
    const mine = app.heard.filter(([kind]) => kind !== "move");
    return JSON.stringify(mine.slice(-wanted.length)) === JSON.stringify(wanted);
  }, JSON.stringify(wanted));
const title = (page) => page.textContent("#sharing-title");
const status = (page) => page.textContent("#watch-status");
const press = (code) => [
  ["key", code, 1],
  ["key", code, 0],
];

/** Where the picture of the other screen is, without its black bars. */
const picture = (helper) =>
  helper.evaluate(() => {
    const video = document.querySelector("#screen");
    const box = video.getBoundingClientRect();
    const scale = Math.min(box.width / video.videoWidth, box.height / video.videoHeight);
    const [width, height] = [video.videoWidth * scale, video.videoHeight * scale];
    return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
  });
/** Nearly the same place: half a pixel of the picture is 40 of 65,535. */
const near = ([, x, y], [wantedX, wantedY]) => Math.abs(x - wantedX * 65_535) < 120 && Math.abs(y - wantedY * 65_535) < 160;

test("the helper asks, the person says yes and opens the program, and then the helper can click", async () => {
  const { helper, other } = await session();
  assert.equal(await title(other), "Your helper sees your screen");
  await helper.click("#may-i");
  await other.waitForSelector("[data-when=asked]:not([hidden])");
  assert.match(await status(helper), /They have to say yes/);
  assert.equal(await other.evaluate(() => window.seen.sockets.filter(({ url }) => url.includes("47816")).length), 0, "nobody looks for the program yet");
  await other.click("[data-when=asked] [data-do=allow]");
  await other.waitForFunction(() => window.opened.length > 0);
  assert.deepEqual(await other.evaluate(() => window.opened), ["bloodviewer:open"], "a program from the Store opens by itself");
  // Here, somebody has to do it.
  await other.waitForTimeout(500);
  app = await program();
  await app.met;
  assert.equal(app.origin, server.url.origin);
  await helper.mouse.click(400, 300);
  await helper.waitForTimeout(500);
  assert.deepEqual(app.heard, [], "nothing before the yes in the window of the program");
  assert.equal(await title(other), "Your helper sees your screen");
  app.yes();
  await helper.waitForSelector("#watch[data-clicks]");
  assert.equal(await title(other), "Your helper can click and type");
  await helper.mouse.click(400, 300);
  await heard(["button", 0, 1], ["button", 0, 0]);
  await eventually(() => app.alive > 1, "signs of life");
});

test("the person can offer it, too", async () => {
  const { helper, other } = await session();
  await other.click("[data-when=off]");
  app = await program();
  await app.met;
  app.yes();
  await helper.waitForSelector("#watch[data-clicks]");
});

test("a click lands exactly where it was made", async () => {
  const { helper } = await clicking();
  const box = await picture(helper);
  for (const [x, y] of [[0.25, 0.5], [0.9, 0.1], [0.002, 0.998]]) {
    app.forget();
    await helper.mouse.click(box.x + x * box.width, box.y + y * box.height);
    await heard(["button", 0, 1], ["button", 0, 0]);
    const place = app.of("move").at(-1);
    assert.ok(near(place, [x, y]), `${place} instead of ${[x * 65_535, y * 65_535]}`);
    assert.equal(app.heard[0][0], "move", "first the place, then the button");
  }
  // Another shape of the window has black bars at other sides.
  await helper.setViewportSize({ width: 700, height: 900 });
  const tall = await picture(helper);
  app.forget();
  await helper.mouse.click(tall.x + 0.7 * tall.width, tall.y + 0.3 * tall.height);
  await heard(["button", 0, 1], ["button", 0, 0]);
  assert.ok(near(app.of("move").at(-1), [0.7, 0.3]));
  // In the black bars is nothing, so it is the edge.
  app.forget();
  await helper.mouse.move(tall.x + 0.5 * tall.width, 4);
  await eventually(() => app.of("move").at(-1)?.[2] === 0, "the upper edge");
});

test("dragging, the other buttons and the wheel", async () => {
  const { helper } = await clicking();
  await helper.mouse.move(300, 300);
  await helper.mouse.down();
  await helper.mouse.move(500, 350, { steps: 5 });
  await helper.mouse.up();
  await heard(["button", 0, 1], ["button", 0, 0]);
  const kinds = app.heard.map(([kind, , down]) => (kind === "button" ? down : kind));
  assert.ok(kinds.indexOf("move", kinds.indexOf(1)) < kinds.indexOf(0) && kinds.indexOf("move", kinds.indexOf(1)) > 0, `moves in between: ${kinds}`);
  await helper.mouse.click(300, 300, { button: "right" });
  await heard(["button", 1, 1], ["button", 1, 0]);
  await helper.mouse.click(300, 300, { button: "middle" });
  await heard(["button", 2, 1], ["button", 2, 0]);
  await helper.mouse.down();
  await helper.mouse.down({ button: "right" });
  await helper.mouse.up();
  await helper.mouse.up({ button: "right" });
  await heard(["button", 0, 1], ["button", 1, 1], ["button", 0, 0], ["button", 1, 0]);
  app.forget();
  await helper.mouse.wheel(0, 200);
  await eventually(() => app.of("wheel").reduce((sum, [, y]) => sum + y, 0) === -240, "two steps down");
});

test("everything that can be typed arrives, whatever keyboard anybody has", async () => {
  const { helper } = await clicking();
  await helper.keyboard.type("Hello, Señor!");
  await eventually(() => app.text() === "Hello, Señor!", "letters");
  await helper.keyboard.insertText("漢字 🐱 €");
  await eventually(() => app.text() === "Hello, Señor!漢字 🐱 €", "characters without a key");
  assert.deepEqual(app.of("key"), [], "letters aren't keys");
  await helper.keyboard.press("Enter");
  await heard(...press(0x0d));
  await helper.keyboard.press("Tab");
  await heard(...press(0x09));
  assert.equal(await helper.evaluate(() => document.activeElement.id), "field", "Tab stays with the other computer");
  await helper.keyboard.press("Control+a");
  await heard(["key", 0x11, 1], ...press(0x41), ["key", 0x11, 0]);
  await helper.keyboard.press("Control+Shift+ArrowLeft");
  await heard(["key", 0x11, 1], ["key", 0x10, 1], ...press(0x25), ["key", 0x10, 0], ["key", 0x11, 0]);
  await helper.keyboard.press("Alt+F4");
  await heard(["key", 0x12, 1], ...press(0x73), ["key", 0x12, 0]);
  app.forget();
  // Shift alone, and as a part of a letter, isn't worth a word.
  await helper.keyboard.press("Shift");
  await helper.keyboard.type("Ab");
  await eventually(() => app.text() === "Ab", "after that");
  assert.deepEqual(app.of("key"), []);
  // A click with Ctrl.
  await helper.keyboard.down("Control");
  await helper.mouse.click(300, 300);
  await helper.keyboard.up("Control");
  await heard(["key", 0x11, 1], ["button", 0, 1], ["button", 0, 0], ["key", 0x11, 0]);
});

test("AltGr makes a letter, and no shortcut", { skip: isFirefox }, async () => {
  const { helper } = await clicking();
  // What Windows sends for AltGr+Q on a German keyboard.
  await helper.evaluate(() => {
    const field = document.querySelector("#field");
    const send = (type, key, more) => field.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true, ...more }));
    const both = { ctrlKey: true, altKey: true, modifierAltGraph: true };
    send("keydown", "Control", { ctrlKey: true });
    send("keydown", "AltGraph", both);
    if (send("keydown", "@", { code: "KeyQ", ...both })) document.execCommand("insertText", false, "@");
    send("keyup", "@", both);
    send("keyup", "Control");
    send("keyup", "AltGraph");
  });
  await eventually(() => app.text() === "@", "an at sign");
  assert.deepEqual(app.of("key"), []);
});

test("accents and Chinese arrive when they are finished", { skip: isFirefox }, async () => {
  const { helper } = await clicking();
  const keyboard = await helper.context().newCDPSession(helper);
  const compose = (text) => keyboard.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
  for (const text of ["n", "ni", "你"]) await compose(text);
  await helper.waitForTimeout(200);
  assert.equal(app.text(), "", "not yet");
  await keyboard.send("Input.insertText", { text: "你好" });
  await eventually(() => app.text() === "你好", "finished");
  await helper.keyboard.type("!");
  await eventually(() => app.text() === "你好!", "and it goes on");
});

test("on a Mac, Cmd is Ctrl, Option writes letters, and Ctrl makes the other mouse button", async () => {
  const mac = () => {
    Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => ({ platform: "macOS" }), configurable: true });
    Object.defineProperty(Navigator.prototype, "platform", { get: () => "MacIntel", configurable: true });
  };
  const { helper } = await clicking({ before: [spy, mac] });
  await helper.keyboard.press("Meta+v");
  await heard(["key", 0x11, 1], ...press(0x56), ["key", 0x11, 0]);
  await helper.keyboard.down("Control");
  await helper.mouse.click(300, 300);
  await helper.keyboard.up("Control");
  await heard(["button", 1, 1], ["button", 1, 0]);
  // Option+2 is € on a Spanish keyboard.
  const free = await helper.evaluate(() =>
    document.querySelector("#field").dispatchEvent(new KeyboardEvent("keydown", { key: "€", code: "Digit2", altKey: true, bubbles: true, cancelable: true })),
  );
  assert.ok(free, "it goes into the field");
  app.forget();
  await helper.keyboard.insertText("€");
  await eventually(() => app.text() === "€", "a letter");
  assert.deepEqual(app.of("key"), []);
});

test("a phone can click, drag, scroll and type", { skip: isFirefox }, async () => {
  const { helper } = await clicking({ size: PHONE });
  const box = await picture(helper);
  const fingers = await helper.context().newCDPSession(helper);
  const at = (x, y) => ({ x: box.x + x * box.width, y: box.y + y * box.height });
  const touch = (type, ...points) => fingers.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((point, id) => ({ ...point, id })) });
  const tap = async (x, y) => (await touch("touchStart", at(x, y)), await touch("touchEnd"));

  await tap(0.4, 0.6);
  await heard(["button", 0, 1], ["button", 0, 0]);
  assert.ok(near(app.of("move").at(-1), [0.4, 0.6]), "where the finger was");
  await helper.waitForTimeout(400);
  app.forget();
  await tap(0.4, 0.6);
  await helper.waitForTimeout(80);
  await tap(0.42, 0.61);
  await heard(["button", 0, 1], ["button", 0, 0], ["button", 0, 1], ["button", 0, 0]);
  const moves = app.of("move");
  assert.deepEqual(moves.at(-1), moves[0], "both clicks of a double click are at one place");
  await helper.waitForTimeout(400);

  await touch("touchStart", at(0.7, 0.3));
  await helper.waitForTimeout(700);
  await heard(["button", 1, 1], ["button", 1, 0]);
  await touch("touchEnd");
  await helper.waitForTimeout(100);
  await heard(["button", 1, 1], ["button", 1, 0]);

  app.forget();
  await tap(0.2, 0.2);
  await helper.waitForTimeout(80);
  await touch("touchStart", at(0.2, 0.2));
  await touch("touchMove", at(0.4, 0.4));
  await touch("touchMove", at(0.6, 0.6));
  await touch("touchEnd");
  await heard(["button", 0, 1], ["button", 0, 0], ["button", 0, 1], ["button", 0, 0]);
  assert.ok(near(app.of("move").at(-1), [0.6, 0.6]), "dragged");
  await helper.waitForTimeout(400);

  app.forget();
  await touch("touchStart", at(0.4, 0.8), at(0.6, 0.8));
  await touch("touchMove", at(0.4, 0.4), at(0.6, 0.4));
  await touch("touchEnd");
  await eventually(() => app.of("wheel").reduce((sum, [, y]) => sum + y, 0) < -60, "the page follows the fingers");
  assert.deepEqual(app.of("button"), []);

  // The keyboard of a phone writes into a field, and changes its mind.
  app.forget();
  await helper.click("#keyboard-button");
  assert.equal(await helper.evaluate(() => document.activeElement.id), "field");
  const compose = (text) => fingers.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
  for (const text of ["H", "Ho", "Hol"]) await compose(text);
  await eventually(() => app.text() === "Hol", "letters arrive while a word is written");
  await fingers.send("Input.insertText", { text: "Hello" });
  await heard(...press(0x08), ["letter", "l"], ["letter", "l"], ["letter", "o"]).catch(() => {});
  let written = "";
  for (const [kind, what, down] of app.heard) {
    if (kind === "letter") written += what;
    if (kind === "key" && what === 0x08 && down) written = written.slice(0, -1);
  }
  assert.equal(written, "Hello", "the word was corrected there, too");
  await helper.keyboard.press("Backspace");
  await heard(...press(0x08));
});

test("the bar has the keys that phones don't have", async () => {
  const { helper } = await clicking(isFirefox ? {} : { size: PHONE });
  const key = (name) => helper.click(`[data-key=${name}]`);
  await key("Escape");
  await heard(...press(0x1b));
  await key("Control");
  assert.equal(await helper.getAttribute("[data-key=Control]", "aria-pressed"), "true");
  await key("Alt");
  await key("Delete");
  await heard(["key", 0x11, 1], ["key", 0x12, 1], ...press(0x2e), ["key", 0x11, 0], ["key", 0x12, 0]);
  assert.equal(await helper.getAttribute("[data-key=Control]", "aria-pressed"), "false");
  app.forget();
  await key("Control");
  await key("Control");
  await key("Meta");
  await heard(...press(0x5b));
  assert.equal(app.heard.length, 2, "pressed twice, it is up again");
  // With a letter from the keyboard of the phone.
  await helper.focus("#field");
  await key("Control");
  await helper.keyboard.insertText("c");
  await heard(["key", 0x11, 1], ...press(0x43), ["key", 0x11, 0]);
  assert.equal(app.text(), "");
});

test("the hand of the person comes first, and protected windows are explained", async () => {
  const { helper, other } = await clicking();
  app.say(2);
  await helper.waitForFunction(() => !/You can click/.test(document.querySelector("#watch-status").textContent), null, { timeout: 12_000 });
  assert.equal(await status(helper), "They are using the mouse. Wait a moment.");
  app.say(3);
  await helper.waitForFunction(() => document.querySelector("#watch-status").textContent === "");
  app.say(4);
  await helper.waitForFunction(() => /Their computer protects/.test(document.querySelector("#watch-status").textContent));
  assert.equal(await title(other), "Your helper can click and type");
});

test("pausing stops the clicks, too", async () => {
  const { helper, other } = await clicking();
  await other.click("section:not([hidden]) [data-do=pause]");
  await helper.waitForSelector("#watch[data-paused]");
  await eventually(() => app.of("forget").length === 1, "nothing waits, and all keys are up");
  app.forget();
  await helper.mouse.click(400, 300);
  await helper.keyboard.type("x");
  // Even if the page of the helper were changed, the keys of the person would throw it away.
  await helper.waitForTimeout(500);
  assert.deepEqual(app.heard.filter(([kind]) => kind !== "let go"), []);
  await other.click("section:not([hidden]) [data-do=pause]");
  await helper.waitForSelector("#watch:not([data-paused])");
  await flowing(helper);
  await helper.mouse.click(400, 300);
  await heard(["button", 0, 1], ["button", 0, 0]);
});

test("both can end the clicks, and then it's one yes again", async () => {
  const { helper, other } = await clicking();
  const nothing = async () => {
    await helper.waitForSelector("#watch:not([data-clicks])");
    await eventually(() => app.of("forget").length === 1, "nothing waits, and all keys are up");
    app.forget();
    await helper.mouse.click(400, 300);
    await helper.waitForTimeout(300);
    assert.deepEqual(app.heard, []);
  };
  await other.click("[data-when=on]");
  await helper.waitForFunction(() => document.querySelector("#watch-status").textContent === "You can only look now.");
  await nothing();
  assert.equal(await title(other), "Your helper sees your screen");
  await flowing(helper);

  // The program is still open, so there is nothing to look for, and nothing else to allow.
  app.say(2);
  await helper.click("#may-i");
  assert.equal(await status(helper), "Asked. They have to say yes on their computer.");
  await other.click("[data-when=asked] [data-do=allow]");
  await helper.waitForSelector("#watch[data-clicks]");
  await helper.waitForFunction(() => /They are using the mouse/.test(document.querySelector("#watch-status").textContent));
  app.say(3);
  await helper.mouse.click(400, 300);
  await heard(["button", 0, 1], ["button", 0, 0]);
  assert.equal(app.gone, false);

  await helper.click("#enough");
  await other.waitForSelector("[data-when=off]:not([hidden])");
  await nothing();
  assert.equal(await stage(other), "sharing");
  assert.equal(await helper.evaluate(() => document.querySelector("#view").classList.contains("clickable")), false);
  await other.click("[data-when=off]");
  await helper.waitForSelector("#watch[data-clicks]");
  await other.click("section:not([hidden]) [data-do=stop]");
  await eventually(() => app.gone, "it ends with the session");
});

test("when the session ends, so does the program", async () => {
  const { helper, other } = await clicking();
  await helper.keyboard.down("Shift");
  await other.click("section:not([hidden]) [data-do=stop]");
  await until(helper, "over");
  await eventually(() => app.gone, "gone");
});

test("a no is a no, in the page and in the window of the program", async () => {
  const { helper, other } = await session();
  await helper.click("#may-i");
  await other.click("[data-when=asked] [data-do=refuse]");
  await helper.waitForFunction(() => /rather click themselves/.test(document.querySelector("#watch-status").textContent));
  assert.equal(await helper.isEnabled("#may-i"), true);

  await helper.click("#may-i");
  await other.click("[data-when=asked] [data-do=allow]");
  app = await program();
  await app.met;
  // Nobody can answer before the page has heard that the program is there.
  await other.waitForFunction(() => /The program is open/.test(document.querySelector("#clicks-status").textContent));
  // After a "No", the program just ends.
  await app.stop();
  app = null;
  await other.waitForSelector("[data-when=off]:not([hidden])");
  await helper.waitForFunction(() => !document.querySelector("#may-i").disabled);
  assert.equal(await title(other), "Your helper sees your screen");
});

test("after two times no, nobody is asked again", async () => {
  const { helper, other } = await session();
  for (let times = 0; times < 2; times++) {
    await helper.click("#may-i");
    await other.click("[data-when=asked] [data-do=refuse]");
    await helper.waitForFunction(() => !document.querySelector("#may-i").disabled);
  }
  await helper.click("#may-i");
  await helper.waitForFunction(() => !document.querySelector("#may-i").disabled);
  assert.equal(await other.isVisible("[data-when=asked]"), false);
  // But they can still change their mind.
  assert.equal(await other.isVisible("[data-when=off]"), true);
});

test("the program ends by itself, and everybody is told", async () => {
  const { helper, other } = await clicking();
  await app.stop();
  app = null;
  await helper.waitForSelector("#watch:not([data-clicks])");
  await other.waitForSelector("#note:not([hidden])");
  assert.match(await other.textContent("#note"), /The program has ended/);
});

test("with two screens, the helper can say that it is the other one", async () => {
  const { helper } = await clicking({ screens: [[0, 1920, 1080], [1, 1920, 1080]] });
  await helper.mouse.move(300, 300);
  await eventually(() => app.of("move").at(-1)?.[0] === 0, "the first");
  await helper.click("#other-screen");
  await helper.mouse.move(320, 300);
  await eventually(() => app.of("move").at(-1)?.[0] === 1, "the second");
});

test("a window instead of the screen can't be clicked", async () => {
  const { helper, other } = await session();
  await other.evaluate(() => {
    const [track] = window.seen.screens;
    const real = track.getSettings.bind(track);
    track.getSettings = () => ({ ...real(), displaySurface: "window" });
  });
  await helper.click("#may-i");
  await other.click("[data-when=asked] [data-do=allow]");
  app = await program();
  await app.met;
  app.yes();
  await helper.waitForFunction(() => /share only one window/.test(document.querySelector("#watch-status").textContent));
  assert.match(await other.textContent("#note"), /share your entire screen/);
  await eventually(() => app.gone, "the program is left alone");
});

test("the page explains what to do if the browser says no, and goes on after a yes", { skip: isFirefox }, async (t) => {
  // For the browser, this server is somewhere on the internet now.
  const strict = await launch([`--ip-address-space-overrides=127.0.0.1:${server.url.port}=public`]);
  try {
    const helper = await person(strict, server.url, { before: [spy] });
    await until(helper, "home");
    const { person: other } = await share(helper, (link) => person(strict, link, { before: windows }));
    if (!(await other.evaluate(() => navigator.permissions.query({ name: "loopback-network" }).then(() => true, () => false)))) return t.skip("older than this question");
    app = await program();
    await other.click("[data-when=off]");
    await other.waitForFunction(() => /doesn’t let this page reach/.test(document.querySelector("#clicks-status").textContent));
    await reachPrograms(other);
    await app.met;
    await other.waitForFunction(() => /The program is open/.test(document.querySelector("#clicks-status").textContent));
  } finally {
    await strict.close();
  }
});

test("a Mac has other names for its keys, and its Ctrl waits for the next key", async () => {
  const { helper } = await clicking({ its: 1 });
  const names = () => helper.$$eval("#keys [data-key]", (all) => all.slice(2, 5).map((key) => key.textContent));
  assert.deepEqual(await names(), ["Cmd", "Option", "Ctrl"]);
  await helper.click("[data-key=Meta]");
  assert.equal(await helper.getAttribute("[data-key=Meta]", "aria-pressed"), "true");
  await helper.focus("#field");
  await helper.keyboard.insertText("c");
  await heard(["key", 0x5b, 1], ...press(0x43), ["key", 0x5b, 0]);
  await helper.selectOption("#language", "es").catch(() => {});
  assert.deepEqual(await names(), ["Cmd", "Option", "Ctrl"]);
});

test("the page says what the computer itself asks", async () => {
  const { helper, other } = await session();
  await other.click("[data-when=off]");
  app = await program({ system: 1 });
  await app.met;
  app.say(5);
  await other.waitForFunction(() => /Your Mac asks once/.test(document.querySelector("#clicks-status").textContent));
  await other.waitForTimeout(1_500);
  assert.match(await other.textContent("#clicks-status"), /Your Mac asks once/, "and goes on saying it");
  app.yes();
  await helper.waitForSelector("#watch[data-clicks]");
});

test("a computer that never lets anybody click", async () => {
  const { helper, other } = await session();
  await helper.click("#may-i");
  await other.click("[data-when=asked] [data-do=allow]");
  app = await program({ system: 2 });
  await app.met;
  app.say(6);
  await helper.waitForFunction(() => /doesn’t let anybody click/.test(document.querySelector("#watch-status").textContent));
  assert.match(await other.textContent("#note"), /doesn’t let any program click/);
  await eventually(() => app.gone, "the program is left alone");
});

test("where the hand of the person can't be seen, nobody promises it", async () => {
  const { other } = await clicking({ its: 3 });
  assert.match(await other.textContent("#sharing-words"), /You can take the mouse back/);
});

test("on a Mac and on Linux there is a line to get the program, with a warning", async () => {
  const helper = await open();
  await until(helper, "home");
  const { person: other } = await share(helper, (link) => open(link, { before: system("Linux") }));
  await other.click("[data-when=off]");
  assert.equal(await other.isVisible("#command"), false, "not at first sight");
  await other.click("#get-others summary");
  assert.match(await other.textContent("#command"), /^curl -fsSL https:\/\/bloodviewer\.com\/connect\.sh \| sh$/);
  assert.match(await other.textContent("#get-others"), /Never paste a line because a caller tells you to/);
  assert.equal(await other.isVisible("#get-windows"), false);
});

test("where there is no program yet, nobody is asked", async () => {
  const helper = await open();
  await until(helper, "home");
  const { person: other } = await share(helper, (link) => open(link, { before: system("Android") }));
  assert.equal(await helper.isVisible("#may-i"), false);
  assert.equal(await other.isVisible("#clicks"), false);
});

// ---- A helper who has changed the page ----

/** Gives the test the part that holds the keys, past everything that the page would ask first. */
const changed = [
  spy,
  () => {
    const Real = window.Worker;
    window.Worker = class extends Real {
      constructor(...words) {
        super(...words);
        window.keys = this;
      }
    };
  },
];
const order = (helper, kind, bytes) =>
  helper.evaluate(([kind, bytes]) => window.keys.postMessage(new Uint8Array([kind, bytes.length, 0, 0, 0, ...bytes])), [kind, bytes]);
const wish = (helper, ...bytes) => order(helper, 12, bytes);
const say = (helper, ...bytes) => order(helper, 8, bytes);
const [MAY_I, ENOUGH, OTHER_SCREEN] = [10, 11, 12];

test("a changed page can't click before the yes, nor send nonsense after it", async () => {
  const { helper, other } = await session({ before: changed });
  await wish(helper, 2, 0, 1);
  await other.click("[data-when=off]");
  app = await program();
  await app.met;
  await wish(helper, 2, 0, 1);
  await other.waitForTimeout(500);
  assert.deepEqual(app.heard, [], "before the yes");
  app.yes();
  await helper.waitForSelector("#watch[data-clicks]");
  app.forget();
  for (const nonsense of [[0], [2, 0], [2, 0, 1, 1], [7], [7, 1], [99], [1, 0, 0, 0, 0, 0]]) await wish(helper, ...nonsense);
  await wish(helper, 2, 0, 1);
  await heard(["button", 0, 1]);
  assert.equal(app.heard.length, 1);
});

for (const [name, button, over] of [
  ["Stop", "section:not([hidden]) [data-do=stop]", () => app.gone],
  ["Pause", "section:not([hidden]) [data-do=pause]", () => app.of("forget").length],
  ["Only let them look", "[data-when=on]", () => app.of("forget").length],
]) {
  test(`however many clicks and letters a changed page sends, "${name}" comes before all of them`, async () => {
    // A program that does a hundred things a second, and a helper who wants ten thousand.
    const { helper, other } = await clicking({ before: changed, pause: 10 });
    await helper.evaluate(() => {
      const more = () => {
        for (let i = 0; i < 100; i++) window.keys.postMessage(new Uint8Array([12, 5, 0, 0, 0, 5, 0x41 + (i % 26), 0, 0, 0]));
      };
      window.flood = setInterval(more, 10);
    });
    await eventually(() => app.heard.length > 100, "the flood");
    const before = Date.now();
    await other.evaluate((button) => document.querySelector(button).click(), button);
    await eventually(over, "the end");
    const took = Date.now() - before;
    assert.ok(took < 1_000, `it took ${took} ms`);
    assert.ok(app.most <= 32, `never more than 32 wishes are on the way, and not ${app.most}`);
    const end = app.heard.length;
    await other.waitForTimeout(700);
    assert.equal(app.heard.length, end, "nothing comes after that");
    if (name !== "Stop") assert.deepEqual(app.heard.at(-1), ["forget"]);
    await helper.evaluate(() => clearInterval(window.flood));
  });
}

test("after a flood and a pause, clicks arrive again", async () => {
  const { helper, other } = await clicking({ before: changed, pause: 3 });
  for (let i = 0; i < 300; i++) await wish(helper, 5, 0x41, 0, 0, 0);
  await other.click("section:not([hidden]) [data-do=pause]");
  await helper.waitForSelector("#watch[data-paused]");
  await other.click("section:not([hidden]) [data-do=pause]");
  await helper.waitForSelector("#watch:not([data-paused])");
  await flowing(helper);
  app.forget();
  for (let i = 0; i < 100; i++) await wish(helper, 5, 0x42, 0, 0, 0);
  await eventually(() => app.text() === "B".repeat(100), "all of them, and none from before");
});

test("nobody can put a \"yes\" under a click that was meant for something else", async () => {
  const { helper, other } = await session({ before: changed });
  // The question appears at the moment of a click.
  await say(helper, MAY_I);
  await other.waitForSelector("[data-when=asked]:not([hidden])");
  const press = (button) => other.evaluate((button) => document.querySelector(button).click(), button);
  await press("[data-when=asked] [data-do=allow]");
  await other.waitForTimeout(300);
  assert.equal(await other.isVisible("[data-when=asked]"), true, "the first moment doesn't count");
  await other.click("[data-when=asked] [data-do=allow]");
  app = await program();
  await app.met;
  app.yes();
  await helper.waitForSelector("#watch[data-clicks]");

  // The person wants to press "Only let them look". Just before that, the helper gives it back, and "Let them" is there.
  await say(helper, ENOUGH);
  await other.waitForSelector("[data-when=off]:not([hidden])");
  await press("[data-when=off]");
  await other.waitForTimeout(300);
  assert.equal(await title(other), "Your helper sees your screen");
  app.forget();
  await wish(helper, 2, 0, 1);
  await other.waitForTimeout(300);
  assert.deepEqual(app.of("button"), []);
  await other.click("[data-when=off]");
  await other.waitForFunction(() => /can click and type/.test(document.querySelector("#sharing-title").textContent));
});

test("a question can't be taken back and asked again and again", async () => {
  const { helper, other } = await session({ before: changed });
  for (let times = 0; times < 20; times++) {
    await say(helper, MAY_I);
    await say(helper, ENOUGH);
  }
  await other.waitForTimeout(500);
  assert.equal(await other.isVisible("[data-when=asked]"), true, "it waits for its answer");
  for (let times = 0; times < 2; times++) {
    await other.click("[data-when=asked] [data-do=refuse]");
    await say(helper, MAY_I);
  }
  await other.waitForTimeout(500);
  assert.equal(await other.isVisible("[data-when=asked]"), false, "two answers are enough");
});

test("a changed page can't play with the screens", async () => {
  const { helper, other } = await clicking({ before: changed, screens: [[0, 1920, 1080], [1, 1920, 1080]] });
  for (let times = 0; times < 200; times++) await say(helper, OTHER_SCREEN);
  await wish(helper, 1, 0, 0, 0, 0);
  await eventually(() => app.of("move").length === 1, "a movement");
  assert.ok(app.of("forget").length < 20, `${app.of("forget").length} changes`);
  assert.equal(await title(other), "Your helper can click and type");
});

test("a program of another version is explained, and the right one is found", async () => {
  const { helper, other } = await session();
  app = await program({ old: true });
  await other.click("[data-when=off]");
  await app.met;
  assert.equal(app.address, "/3");
  await other.waitForFunction(() => /too old for this page/.test(document.querySelector("#clicks-status").textContent));
  await app.stop();
  await other.waitForTimeout(1_500);
  assert.match(await other.textContent("#clicks-status"), /too old for this page/, "until there is another one");
  app = await program();
  await app.met;
  app.yes();
  await helper.waitForSelector("#watch[data-clicks]");
});

test("whatever a changed page sends, nothing is clicked without a yes, and \"Stop\" works", async () => {
  const { helper, other } = await session({ before: changed });
  app = await program();
  // Everything that the keys of a helper would seal: messages, wishes, connection details and addresses, for ten seconds.
  const count = await helper.evaluate(async () => {
    const random = (most) => Math.floor(Math.random() * most);
    const bytes = (most) => crypto.getRandomValues(new Uint8Array(random(most)));
    const order = (kind, ...parts) => {
      const all = [Uint8Array.of(kind)];
      for (const part of parts) all.push(new Uint8Array(new Uint32Array([part.length]).buffer), part);
      window.keys.postMessage(new Uint8Array(all.flatMap((part) => [...part])));
    };
    const text = (words) => new TextEncoder().encode(words);
    const own = window.seen.calls.at(-1).localDescription.sdp.split("\r\n");
    /** The details of this connection after an accident. */
    const details = () => {
      const lines = [...own];
      for (let i = 0; i <= random(3); i++) {
        const at = random(lines.length);
        [() => lines.splice(at, 1), () => lines.splice(at, 0, lines[random(lines.length)]), () => (lines[at] = lines[at].slice(0, random(40))), () => (lines[at] += " 99999")][random(4)]();
      }
      return random(5) ? lines.join("\r\n") : String.fromCharCode(...bytes(300));
    };
    const address = () => JSON.stringify([null, 7, { candidate: "x" }, { candidate: `candidate:1 1 udp 1 ${random(256)}.1.1.1 9 typ host`, sdpMLineIndex: random(5), sdpMid: "9" }][random(4)]);
    let count = 0;
    for (const end = performance.now() + 10_000; performance.now() < end; count++) {
      const what = random(100);
      if (what < 45) order(8, Uint8Array.of(random(16), ...bytes(6)));
      else if (what < 90) order(12, Uint8Array.of(random(9), ...bytes(8)));
      else if (what < 94) order(3, new Uint8Array(new Uint32Array([random(4)]).buffer), text(details()));
      else if (what < 99) order(4, text(random(3) ? address() : String(bytes(50))));
      else order(5);
      if (count % 20 === 0) await new Promise((done) => setTimeout(done, 1));
    }
    return count;
  });
  assert.ok(count > 2_000, `${count} messages`);
  assert.equal(app.address, undefined, "nobody has looked for the program");
  assert.equal(await stage(other), "sharing");
  await other.evaluate(() => document.querySelector("section:not([hidden]) [data-do=stop]").click());
  await until(other, "over");
  assert.ok(await other.evaluate(() => window.seen.screens.every((track) => track.readyState === "ended")), "nothing is shared any more");
  assert.deepEqual(app.heard, []);
});
