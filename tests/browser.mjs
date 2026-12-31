// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Two people in two browser windows, with a screen that the browser makes up for tests.
import assert from "node:assert/strict";
import { chromium, firefox } from "playwright-core";
import { existsSync } from "node:fs";

/** `FIREFOX=1` uses Playwright's Firefox, `CHROMIUM=/path` another Chrome or Edge. */
export const isFirefox = Boolean(process.env.FIREFOX);
export const findChromium = () => process.env.CHROMIUM ?? ["/opt/google/chrome/chrome"].find(existsSync);

export async function launch(more = [], executablePath = findChromium()) {
  if (isFirefox) {
    return firefox.launch({
      firefoxUserPrefs: {
        "media.navigator.streams.fake": true,
        "media.navigator.permission.disabled": true,
        "media.getdisplaymedia.enabled": true,
        "media.autoplay.default": 0,
        "media.peerconnection.ice.loopback": true,
        "media.peerconnection.ice.obfuscate_host_addresses": false,
      },
    });
  }
  return chromium.launch({
    executablePath,
    channel: executablePath ? undefined : process.env.CHANNEL ?? "chrome",
    args: [
      "--use-fake-device-for-media-stream=display-media-type=monitor,fps=60",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
      ...more,
    ],
  });
}

export const PHONE = { width: 390, height: 844 };
export const COMPUTER = { width: 1280, height: 800 };

/** Opens a page as a new person, and collects everything that goes wrong in it. */
export async function person(browser, url, { size = COMPUTER, before = spy, locale = "en-US" } = {}) {
  const context = await browser.newContext({
    viewport: size,
    locale,
    ...(isFirefox ? {} : { hasTouch: size === PHONE, permissions: ["microphone", "clipboard-read", "clipboard-write"] }),
  });
  const page = await context.newPage();
  page.problems = [];
  page.on("console", (line) => {
    // Computers without a graphics card talk a lot about their speed.
    if (line.type() === "error" && !line.text().includes("GL Driver Message")) page.problems.push(line.text());
  });
  page.on("pageerror", (error) => page.problems.push(String(error)));
  if (isFirefox) await page.addInitScript(drawnScreen);
  for (const script of [before].flat()) await page.addInitScript(script);
  // Building a small network for a test makes Chrome believe for a moment that the computer has moved.
  await page.goto(String(url)).catch(async (error) => {
    if (!/ERR_NETWORK_CHANGED/.test(error)) throw error;
    await page.waitForTimeout(1_000);
    await page.goto(String(url));
  });
  return page;
}

/** Firefox can't clean up after a person whose small window is still open. */
export async function leave(page) {
  await page.evaluate(() => window.documentPictureInPicture?.window?.close()).catch(() => {});
  await page.context().close();
}

export const stage = (page) => page.evaluate(() => document.body.dataset.stage);
export const until = (page, name, timeout = 20_000) =>
  page
    .waitForFunction((name) => document.body.dataset.stage === name, name, { timeout })
    .catch(async (error) => {
      const words = await page.evaluate(() => document.querySelector("section:not([hidden])")?.innerText).catch(() => "");
      throw new Error(`not "${name}" but: ${words}\n${page.problems.join("\n")}`, { cause: error });
    });

/** Answers the question of the browser whether this page may reach programs on the same computer. */
export async function reachPrograms(page, setting = "granted") {
  const browser = page.context().browser();
  const [tab, root] = [await page.context().newCDPSession(page), await browser.newBrowserCDPSession()];
  const { browserContextId } = (await tab.send("Target.getTargetInfo")).targetInfo;
  await root.send("Browser.setPermission", { permission: { name: "loopback-network" }, setting, origin: new URL(page.url()).origin, browserContextId });
}

/** The person says that they know the helper, and shares the screen. */
export async function known(page) {
  await until(page, "question");
  // With this click, the browser asks for the screen.
  await page.click("[data-do=known]");
  await page.waitForFunction(() => document.body.dataset.stage !== "question");
}

/** The helper makes a link, and the person opens it and shares the screen. */
export async function ring(helper, open) {
  await helper.click("[data-do=invite]");
  await until(helper, "link");
  const link = await helper.inputValue("#link");
  const person = await open(link);
  await known(person);
  return { person, link };
}

/** Until both have the connection, and the helper sees the six digits. */
export async function meet(helper, open) {
  const met = await ring(helper, open);
  await Promise.all([until(helper, "code"), until(met.person, "type")]);
  return { ...met, code: await helper.textContent("#code") };
}

/** Until the helper sees the screen. */
export async function share(helper, open) {
  const met = await meet(helper, open);
  await met.person.fill("#typed", met.code);
  await Promise.all([until(helper, "watch"), until(met.person, "sharing")]);
  await flowing(helper);
  return met;
}

/** Firefox makes up cameras for tests, but no screens. So this one is drawn. */
const drawnScreen = () => {
  if (!navigator.mediaDevices) return;
  navigator.mediaDevices.getDisplayMedia = async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1280, height: 720 });
    const pen = canvas.getContext("2d");
    let step = 0;
    setInterval(() => {
      step += 1;
      pen.fillStyle = "#234";
      pen.fillRect(0, 0, 1280, 720);
      pen.fillStyle = "#fff";
      pen.fillRect((step * 8) % 1280, 200, 120, 300);
    }, 33);
    return canvas.captureStream(30);
  };
};

/** Keeps hold of the browser objects that the page creates, so that a test can look at them. */
export const spy = () => {
  window.seen = { calls: [], sockets: [], sent: [], screens: [] };
  const Call = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Call {
    constructor(...options) {
      super(...options);
      window.seen.calls.push(this);
    }
  };
  const Socket = window.WebSocket;
  window.WebSocket = class extends Socket {
    constructor(...options) {
      super(...options);
      window.seen.sockets.push(this);
    }
    send(data) {
      if (typeof data !== "string") window.seen.sent.push(new TextDecoder("latin1").decode(data));
      super.send(data);
    }
  };
  const send = RTCDataChannel.prototype.send;
  RTCDataChannel.prototype.send = function (data) {
    window.seen.sent.push(new TextDecoder("latin1").decode(data));
    return send.call(this, data);
  };
  const devices = navigator.mediaDevices;
  if (devices?.getDisplayMedia) {
    const pick = devices.getDisplayMedia.bind(devices);
    devices.getDisplayMedia = async (wish) => {
      const stream = await pick(wish);
      window.seen.screens.push(...stream.getTracks());
      return stream;
    };
  }
};

/** What has arrived from the other side, and what has left. */
export const traffic = (page) =>
  page.evaluate(async () => {
    const stats = [...(await window.seen.calls.at(-1).getStats()).values()];
    const of = (type, kind) => stats.find((entry) => entry.type === type && entry.kind === kind) ?? {};
    const [came, went, sound] = [of("inbound-rtp", "video"), of("outbound-rtp", "video"), of("inbound-rtp", "audio")];
    return {
      codec: stats.find((entry) => entry.id === came.codecId)?.mimeType,
      decoded: came.framesDecoded ?? 0,
      received: came.bytesReceived ?? 0,
      size: [came.frameWidth, came.frameHeight],
      sent: went.framesSent ?? 0,
      sound: sound.totalAudioEnergy ?? 0,
      soundBytes: sound.bytesReceived ?? 0,
    };
  });

/** Fails unless the picture is moving right now. */
export async function flowing(helper) {
  const before = (await traffic(helper)).decoded;
  for (let tries = 0; tries < 80; tries++) {
    await helper.waitForTimeout(250);
    if ((await traffic(helper)).decoded > before + 8) return;
  }
  assert.fail("no picture arrives");
}
