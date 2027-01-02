// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// A whole session on the real address, after every release. SITE names another one.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { test } from "node:test";
import WebSocket from "ws";
import { flowing, launch, meet, person, PHONE, reachPrograms, share, spy, until } from "./browser.mjs";
import { program } from "./program.mjs";

const site = new URL(process.env.SITE ?? "https://bloodviewer.com");

test("the newest page is online", async () => {
  const names = ["index.html", "app.js", "connector.js", "languages.js", "style.css", "bv_cipher_bg.wasm", "connect.sh", "get/bloodviewer-mac.zip"];
  const ours = names.map((name) => readFileSync(new URL(`../dist/${name}`, import.meta.url)));
  const same = async () => {
    for (const [at, name] of names.entries()) {
      const path = name === "index.html" ? "" : name;
      const theirs = Buffer.from(await (await fetch(new URL(`${path}?${Date.now()}`, site))).arrayBuffer());
      if (!theirs.equals(ours[at])) return name;
    }
    return null;
  };
  let different = await same();
  for (let tries = 0; different && tries < 30; tries++) {
    await wait(10_000);
    different = await same();
  }
  assert.equal(different, null, "not the same as here");
});

test("the room lets our page in, and nobody else", async () => {
  const name = "0123456789abcdef".repeat(2);
  const answer = (origin) =>
    new Promise((done) => {
      const socket = new WebSocket(new URL(`/r/${name}/${name}`, site.href.replace("http", "ws")), { origin });
      socket.on("open", () => (socket.close(), done("open")));
      socket.on("unexpected-response", (_, response) => done(response.statusCode));
      socket.on("error", (error) => done(String(error)));
    });
  assert.equal(await answer(site.origin), "open");
  assert.equal(await answer("https://example.com"), 403);
});

test("a phone sees the screen of a computer", async () => {
  const browser = await launch();
  try {
    const helper = await person(browser, site, { size: PHONE, locale: "es-ES" });
    await until(helper, "home");
    const start = Date.now();
    const { person: other, code } = await meet(helper, (link) => person(browser, link));
    await other.locator("#typed").pressSequentially(code.replace(" ", ""));
    await until(helper, "watch");
    await flowing(helper);
    console.log(`# from the first click to a moving picture: ${((Date.now() - start) / 1_000).toFixed(1)} s`);
    // The window that stays on top of everything, and its pause.
    await other.waitForFunction(() => window.documentPictureInPicture.window?.document.querySelector("[data-do=pause]"));
    await other.evaluate(() => window.documentPictureInPicture.window.document.querySelector("[data-do=pause]").click());
    await helper.waitForFunction(() => document.querySelector("#watch-status").textContent.includes("ha pausado"));
  } finally {
    await browser.close();
  }
});

test("a click from a phone reaches the small program, after the browser has asked", async () => {
  const browser = await launch();
  const app = await program();
  try {
    const helper = await person(browser, site, { size: PHONE });
    await until(helper, "home");
    const windows = `Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => ({ platform: "Windows" }), configurable: true })`;
    const { person: other } = await share(helper, (link) => person(browser, link, { before: [spy, windows] }));
    await helper.click("#may-i");
    await other.click("[data-when=asked] [data-do=allow]");
    // This page comes from the internet, so a browser without a person says no at first.
    if (site.hostname !== "127.0.0.1") await other.waitForFunction(() => /doesn’t let this page reach/.test(document.querySelector("#clicks-status").textContent));
    await reachPrograms(other);
    await app.met;
    assert.equal(app.origin, site.origin);
    app.yes();
    await helper.waitForSelector("#watch[data-clicks]");
    await helper.touchscreen.tap(195, 330);
    for (let tries = 0; tries < 50 && app.of("button").length < 2; tries++) await wait(100);
    assert.deepEqual(app.of("button"), [[0, 1], [0, 0]]);
  } finally {
    await browser.close();
    await app.stop();
  }
});
