// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Takes the pictures for the Microsoft Store, in three languages, and the one at the top of README.md. The shared screen is drawn, so nobody's desktop is
// in them. Everything else is the real page in a real session.
//     cargo xtask && cd tests && node ../store/pictures.mjs
import { fileURLToPath } from "node:url";
import { launch, person, PHONE, share, spy, until } from "../tests/browser.mjs";
import { program } from "../tests/program.mjs";
import { serve } from "../tests/server.mjs";

const size = { width: 1366, height: 768 };
const folder = fileURLToPath(new URL("pictures/", import.meta.url));
const TEXTS = {
  en: ["Letter to the landlord", "Dear Mr Brown,", "The heating is cold again. Could somebody have a look at it?", "Thank you, and best wishes"],
  es: ["Carta al casero", "Estimado señor Moreno:", "La calefacción vuelve a estar fría. ¿Podría venir alguien a verla?", "Muchas gracias y un saludo"],
  zh: ["给房东的信", "王先生：", "暖气又不热了，能请人来看一下吗？", "谢谢，祝好"],
};

/** A quiet desktop with one window. */
const drawn = (texts) => {
  navigator.mediaDevices.getDisplayMedia = async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1920, height: 1080 });
    const pen = canvas.getContext("2d");
    const box = (colour, x, y, w, h, r = 0) => {
      pen.fillStyle = colour;
      pen.beginPath();
      pen.roundRect(x, y, w, h, r);
      pen.fill();
    };
    const draw = () => {
      const sky = pen.createLinearGradient(0, 0, 1920, 1080);
      sky.addColorStop(0, "#2b3a55");
      sky.addColorStop(1, "#7a8fb5");
      box(sky, 0, 0, 1920, 1080);
      box("#e8ecf3", 0, 1024, 1920, 56);
      for (let at = 0; at < 6; at++) box(["#4a6fa5", "#c97b4a", "#5f9e6e", "#8a6fb0", "#b0596f", "#6f8a9e"][at], 760 + at * 68, 1034, 36, 36, 8);
      box("#0004", 392, 152, 1120, 740, 14);
      box("#ffffff", 380, 140, 1120, 740, 12);
      box("#e8ecf3", 380, 140, 1120, 56, 12);
      pen.fillStyle = "#222";
      pen.font = "26px system-ui, sans-serif";
      pen.fillText(texts[0], 410, 178);
      pen.font = "34px system-ui, sans-serif";
      texts.slice(1).forEach((line, at) => pen.fillText(line, 440, 290 + at * 90));
      pen.fillStyle = "#111";
      pen.strokeStyle = "#fff";
      pen.lineWidth = 3;
      const arrow = new Path2D("M980 640v46l12-11 8 19 9-4-8-18h16Z");
      pen.fill(arrow);
      pen.stroke(arrow);
    };
    setInterval(draw, 33);
    draw();
    const stream = canvas.captureStream(30);
    stream.getVideoTracks()[0].getSettings = () => ({ width: 1920, height: 1080, displaySurface: "monitor" });
    return stream;
  };
};
const windows = `Object.defineProperty(Navigator.prototype, "userAgentData", { get: () => ({ platform: "Windows" }), configurable: true });
  // This Windows is only a word, so nothing may open there.
  Object.defineProperty(HTMLIFrameElement.prototype, "src", { set() {} })`;

const server = await serve();
const browser = await launch();
for (const [language, locale] of [["en", "en-US"], ["es", "es-ES"], ["zh", "zh-CN"]]) {
  const picture = async (page, name) => {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${folder}${language}-${name}.png` });
  };
  const helper = await person(browser, server.url, { size, locale });
  await until(helper, "home");
  const before = [spy, `(${drawn})(${JSON.stringify(TEXTS[language])})`, windows];
  const { person: other } = await share(helper, (link) => person(browser, link, { size, before, locale }));
  await helper.click("#may-i");
  await other.waitForSelector("[data-when=asked]:not([hidden])");
  await picture(other, "1-question");
  await other.click("[data-when=asked] [data-do=allow]");
  const app = await program();
  await app.met;
  app.yes();
  await helper.waitForSelector("#watch[data-clicks]");
  await picture(other, "2-person");
  await helper.waitForFunction(() => document.querySelector("#watch-status").textContent === "", null, { timeout: 20_000 });
  await picture(helper, "3-helper");
  await other.context().close();
  await helper.context().close();
  await app.stop();
}

// A phone that helps, and the computer that it sees.
{
  const locale = "en-US";
  const helper = await person(browser, server.url, { size: PHONE, locale });
  await until(helper, "home");
  const before = [spy, `(${drawn})(${JSON.stringify(TEXTS.en)})`, windows];
  const { person: other } = await share(helper, (link) => person(browser, link, { size: { width: 1180, height: 700 }, before, locale }));
  await helper.click("#may-i");
  await other.click("[data-when=asked] [data-do=allow]");
  const app = await program();
  await app.met;
  app.yes();
  await helper.waitForSelector("#watch[data-clicks]");
  await helper.waitForFunction(() => document.querySelector("#watch-status").textContent === "", null, { timeout: 20_000 });
  await helper.waitForTimeout(700);
  const [phone, computer] = (await Promise.all([helper, other].map((page) => page.screenshot()))).map((png) => `data:image/png;base64,${png.toString("base64")}`);
  const sheet = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1.5 });
  await sheet.setContent(`<style>
    body { margin: 0; height: 640px; background: radial-gradient(70% 90% at 45% 50%, #4a0a10, #0a0a0b); font: 600 20px "IBM Plex Sans", system-ui, sans-serif; color: #ff8f8f; }
    figure { position: absolute; margin: 0; text-align: center; }
    img { display: block; border: 3px solid #b0333a; box-shadow: 0 18px 60px #000c; }
    figcaption { margin-top: 16px; }
    .phone { left: 70px; top: 34px; } .phone img { height: 528px; border-radius: 30px; }
    .computer { right: 60px; top: 62px; } .computer img { width: 810px; border-radius: 14px; }
  </style><figure class="phone"><img src="${phone}"><figcaption>The helper, on any device</figcaption></figure>
  <figure class="computer"><img src="${computer}"><figcaption>The person who needs help</figcaption></figure>`);
  await sheet.screenshot({ path: fileURLToPath(new URL("../docs/pictures/bloodviewer.png", import.meta.url)) });
  await app.stop();
}
await browser.close();
await server.stop();
process.exit(0);
