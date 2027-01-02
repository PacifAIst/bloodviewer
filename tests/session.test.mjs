// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Whole sessions between two browser windows, with the real room in between.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, afterEach, before, test } from "node:test";
import { serve } from "./server.mjs";
import { flowing, isFirefox, known, launch, leave, meet, person, PHONE, ring, share, spy, stage, traffic, until } from "./browser.mjs";

let server, browser;
const pages = [];
before(async () => {
  server = await serve();
  browser = await launch();
  console.log(`# ${browser.browserType().name()} ${browser.version()}`);
});
afterEach(() => Promise.all(pages.splice(0).map(leave)));
after(async () => {
  await browser.close();
  await server.stop();
});

async function open(link, more) {
  const page = await person(browser, link ?? server.url, more);
  pages.push(page);
  return page;
}
const opener = (more) => (link) => open(link, more);
const home = async (more) => {
  const page = await open(undefined, more);
  await until(page, "home");
  return page;
};
const title = (page) => page.textContent("#over-title");
/** Browsers say this about the made-up screen, not about the page. */
const real = (problems) => problems.filter((text) => !/camera is not allowed/.test(text));
const wrong = (code) => (code === "000 000" ? "111 111" : "000 000");
/** Somebody who presses "Cancel" when the browser asks for the screen, as long as `declined` is there. */
const declines = () => {
  window.declined = true;
  const real = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getDisplayMedia = (wish) => (window.declined ? Promise.reject(new DOMException("Permission denied", "NotAllowedError")) : real(wish));
};
const live = (page) => page.evaluate(() => window.seen.screens.filter((track) => track.readyState === "live").length);

test("a phone sees the screen of a computer, and nobody in between can read anything", async () => {
  const helper = await home({ size: PHONE });
  const { person: other, link, code } = await meet(helper, open);
  assert.match(code, /^\d{3} \d{3}$/);
  // The person's page must never know the code, or people would copy it.
  const text = await other.evaluate(() => document.documentElement.outerHTML + document.documentElement.textContent);
  assert.ok(!text.includes(code) && !text.includes(code.replace(" ", "")));
  await other.waitForTimeout(1_500);
  assert.equal((await traffic(other)).sent, 0, "nothing leaves before the code");
  assert.equal((await traffic(helper)).received, 0);

  await other.fill("#typed", code.replace(" ", ""));
  await Promise.all([until(helper, "watch"), until(other, "sharing")]);
  await flowing(helper);
  const { codec, size } = await traffic(helper);
  assert.equal(codec, "video/VP9");
  assert.ok(size[0] >= 640, String(size));
  await helper.waitForFunction(() => /^\d+ × \d+ · [1-9]\d* pictures a second · direct$/.test(document.querySelector("#route").textContent));

  const secret = link.split("#")[1];
  assert.equal(secret.length, 47);
  for (const page of [helper, other]) {
    assert.ok(!page.url().includes(secret), "the secret is not in the address bar");
    assert.equal(await page.evaluate(() => sessionStorage.getItem("link")), null, "nor kept anywhere");
    const sent = await page.evaluate(() => window.seen.sent.join("\n"));
    assert.ok(sent.length > 1_000);
    for (const word of ["candidate", "fingerprint", "ice-pwd", secret]) assert.ok(!sent.includes(word), `"${word}" can be read`);
    assert.deepEqual(real(page.problems), []);
  }
});

test("a mistake in the page can't show the screen before the code", async () => {
  const { person: other, code } = await meet(await home(), open);
  const [helper] = pages;
  await other.evaluate(async () => {
    const senders = window.seen.calls.at(-1).getSenders();
    const [track] = window.seen.screens;
    for (const sender of senders) await sender.replaceTrack(track).catch(() => {});
  });
  await other.waitForTimeout(3_000);
  assert.equal((await traffic(helper)).received, 0, "the keys refuse it");
  // And it still works afterwards.
  await other.fill("#typed", code);
  await until(helper, "watch");
  await flowing(helper);
});

test("wrong digits", async () => {
  const helper = await home();
  const { person: other, code } = await meet(helper, open);
  await other.fill("#typed", "12");
  await other.press("#typed", "Enter");
  await other.waitForFunction(() => /six digits/.test(document.querySelector("#type-status").textContent));
  for (let tries = 0; tries < 2; tries++) {
    await other.fill("#typed", wrong(code));
    await other.waitForFunction((left) => document.querySelector("#type-status").textContent.endsWith(`Tries left: ${left}`), 2 - tries);
    assert.equal((await other.textContent("#cells")).replace(/\s/g, ""), wrong(code).replace(" ", ""), "people can compare them");
    assert.equal(await stage(helper), "code");
  }
  await other.fill("#typed", wrong(code));
  await Promise.all([until(other, "over"), until(helper, "over")]);
  assert.equal(await title(other), "Three times the wrong digits");
  assert.equal((await live(other)) + (await traffic(helper).then(({ received }) => received)), 0);
});

test("both can talk, and the helper already before the code", { skip: isFirefox }, async () => {
  const helper = await home();
  const { person: other, code } = await meet(helper, open);
  await helper.click("section:not([hidden]) .talk");
  await other.waitForFunction(() => document.querySelector("#sound").srcObject);
  const heard = async (page) => {
    for (let tries = 0; tries < 60; tries++) {
      if ((await traffic(page)).sound > 0) return true;
      await page.waitForTimeout(250);
    }
    return false;
  };
  assert.ok(await heard(other), "the digits can be read aloud");
  await other.fill("#typed", code);
  await until(other, "sharing");
  assert.equal((await traffic(helper)).sound, 0);
  await other.click("section:not([hidden]) .talk");
  assert.ok(await heard(helper));
  assert.equal(await other.innerText("section:not([hidden]) .talk"), "Stop talking");
  await other.click("section:not([hidden]) .talk");
  assert.equal(await other.innerText("section:not([hidden]) .talk"), "Talk");
});

test("everybody can stop, and nothing goes on", async () => {
  const ways = {
    "the person": ({ other }) => other.click("section:not([hidden]) [data-do=stop]"),
    "the helper": ({ helper }) => helper.click("section:not([hidden]) [data-do=stop]"),
    "the browser of the person": ({ other }) => other.evaluate(() => window.seen.screens[0].dispatchEvent(new Event("ended"))),
    "closing the page": ({ other }) => other.goto("about:blank"),
  };
  for (const [who, stop] of Object.entries(ways)) {
    const helper = await home();
    const { person: other, link } = await share(helper, open);
    await stop({ helper, other });
    await until(helper, "over");
    assert.equal(await helper.evaluate(() => document.querySelector("#screen").srcObject), null);
    if (who !== "closing the page") {
      await until(other, "over");
      assert.equal(await live(other), 0, `${who}: the screen is still captured`);
    }
    // The link has done its work. Whoever finds it later is alone in the room.
    const late = await open(link);
    await known(late);
    await until(late, "waiting");
    await late.waitForTimeout(500);
    assert.equal(await stage(late), "waiting");
  }
});

test("a third person is sent away, and the session goes on", async () => {
  const helper = await home();
  const { link } = await share(helper, open);
  const third = await open(link);
  await known(third);
  await until(third, "over");
  assert.equal(await title(third), "Two people are here already");
  assert.equal(await live(third), 0);
  for (const page of pages.slice(0, 2)) await page.waitForFunction(() => /was sent away/.test(document.querySelector("#note:not([hidden])")?.textContent));
  await flowing(helper);
});

test("a session survives losing the room", async () => {
  const helper = await home();
  await share(helper, open);
  for (const page of pages) await page.evaluate(() => window.seen.sockets.at(-1).close());
  await helper.waitForTimeout(3_000);
  await flowing(helper);
  assert.ok((await helper.evaluate(() => window.seen.sockets.length)) > 1, "it has come back to the room");
});

test("loading the page again doesn't lose the link", async () => {
  const helper = await home();
  await helper.click("[data-do=invite]");
  await until(helper, "link");
  const link = await helper.inputValue("#link");
  await helper.reload();
  await until(helper, "link");
  assert.equal(await helper.inputValue("#link"), link);
  const other = await open(link);
  await until(other, "question");
  await other.reload();
  await known(other);
  await Promise.all([until(helper, "code"), until(other, "type")]);
});

test("files of two versions are no dead end", async () => {
  const helper = await home();
  await helper.click("[data-do=invite]");
  await until(helper, "link");
  const other = await open("about:blank");
  let times = 0;
  await other.context().route("**/app.js", (route) => {
    times += 1;
    if (times > 2) return route.continue();
    return route.fulfill({ contentType: "text/javascript", body: 'import { gone } from "./connector.js"; gone();' });
  });
  await other.goto(await helper.inputValue("#link"));
  await until(other, "question");
  assert.ok(times > 2, "it has tried again");
});

test("whoever leaves before the code can come back", async () => {
  const helper = await home();
  await helper.click("[data-do=invite]");
  await until(helper, "link");
  const link = await helper.inputValue("#link");
  const first = await open(link, { before: declines });
  await known(first);
  await first.click("section:not([hidden]) [data-do=home]");
  await until(first, "home");
  assert.equal(await stage(helper), "link");
  const other = await open(link);
  await known(other);
  await Promise.all([until(helper, "code"), until(other, "type")]);
});

test("whoever was contacted by a stranger is stopped, and that link stays closed", async () => {
  const helper = await home();
  await helper.click("[data-do=invite]");
  await until(helper, "link");
  const link = await helper.inputValue("#link");
  const other = await open(link);
  await until(other, "question");
  await other.click("[data-do=stranger]");
  await until(other, "scam");
  assert.equal(await other.textContent("section:not([hidden]) h1"), "Stop here. This is how scams begin");
  assert.equal(await other.locator("section:not([hidden]) button").count(), 0, "there is nothing to press");
  assert.equal(await other.evaluate(() => window.seen.sockets.length), 0, "the other side learns nothing");
  // Again, in the same browser: a new tab, and after going away.
  for (const page of [await other.context().newPage(), other]) {
    await page.goto("about:blank");
    await page.goto(link);
    await until(page, "scam");
  }
  assert.equal(await stage(helper), "link");
  // What it remembers doesn't open the link.
  const kept = await other.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  assert.ok(!kept.includes(link.split("#")[1]));
  // A new link, from somebody they know, works.
  await helper.click("section:not([hidden]) [data-do=stop]");
  await helper.click("section:not([hidden]) [data-do=home]");
  await helper.click("[data-do=invite]");
  await until(helper, "link");
  await other.goto("about:blank");
  await other.goto(await helper.inputValue("#link"));
  await until(other, "question");
});

/** The small window, as the page has it. This works in every browser. */
const small = {
  open: (page) => page.waitForFunction(() => window.documentPictureInPicture.window?.document.querySelector("#small-title")?.textContent, null, { timeout: 8_000 }),
  title: (page) => page.evaluate(() => window.documentPictureInPicture.window.document.querySelector("#small-title").textContent),
  press: (page, name) => page.evaluate((name) => window.documentPictureInPicture.window.document.querySelector(`[data-do=${name}]`).click(), name),
  close: (page) => page.evaluate(() => window.documentPictureInPicture.window.close()),
};

/** Types like a person, so that the browser allows the small window. */
async function shareAndFloat(helper) {
  const met = await meet(helper, open);
  await met.person.locator("#typed").pressSequentially(met.code.replace(" ", ""), { delay: 30 });
  await small.open(met.person);
  await Promise.all([until(helper, "watch"), until(met.person, "sharing")]);
  await flowing(helper);
  return met;
}
const still = async (helper) => {
  await helper.waitForTimeout(700);
  const before = (await traffic(helper)).decoded;
  await helper.waitForTimeout(1_500);
  assert.equal((await traffic(helper)).decoded, before, "the screen can still be seen");
};
const sees = (page, id, words) => page.waitForFunction(([id, words]) => document.querySelector(id).textContent.includes(words), [id, words]);
const go = "section:not([hidden]) [data-do=pause]";

test("a small window stays on top, with a pause and a stop", async () => {
  const helper = await home();
  const { person: other } = await shareAndFloat(helper);
  assert.equal(await small.title(other), "Your helper sees your screen");
  assert.ok(await other.isVisible("#small-hint"));
  await small.press(other, "pause");
  await sees(helper, "#watch-status", "They have paused");
  assert.equal(await helper.evaluate(() => getComputedStyle(document.querySelector("#screen")).visibility), "hidden");
  await still(helper);
  assert.equal(await small.title(other), "Paused");
  assert.equal(await other.textContent("#sharing-title"), "Paused");
  assert.equal(await other.title(), "Paused");
  await small.press(other, "pause");
  await helper.waitForFunction(() => document.querySelector("#watch-status").textContent === "");
  await flowing(helper);
  await small.press(other, "stop");
  await Promise.all([until(helper, "over"), until(other, "over")]);
  assert.equal(await live(other), 0);
  assert.equal(await other.evaluate(() => window.documentPictureInPicture.window), null, "the small window is gone too");
  for (const page of [helper, other]) assert.deepEqual(real(page.problems), []);
});

test("closing the small window hides the screen, and it comes back together with the picture", async () => {
  const helper = await home();
  const { person: other } = await shareAndFloat(helper);
  await small.close(other);
  await sees(helper, "#watch-status", "They have paused");
  await still(helper);
  assert.equal(await other.innerText(go), "Go on");
  await other.click(go);
  await small.open(other);
  await flowing(helper);
  assert.equal(await other.innerText(go), "Pause");
});

test("without the small window, everything is on the page", async () => {
  const helper = await home();
  const { person: other } = await share(helper, opener({ before: `(${spy})(); delete window.documentPictureInPicture;` }));
  assert.equal(await other.isVisible("#small-hint"), false);
  await other.click(go);
  await sees(helper, "#watch-status", "They have paused");
  await still(helper);
  await other.click(go);
  await flowing(helper);
});

test("a mistake in the page can't show a hidden screen", async () => {
  const helper = await home();
  const { person: other } = await share(helper, open);
  await other.click(go);
  await sees(helper, "#watch-status", "They have paused");
  await other.evaluate(async () => {
    const [, picture] = window.seen.calls.at(-1).getSenders();
    await picture.replaceTrack(window.seen.screens[0]);
  });
  await still(helper);
});

test("somebody in between, with the link and the server in their hands, sees nothing", async () => {
  // The person is sent to another room. There, the attacker plays the helper. In the real room, the attacker plays the
  // person. Both ends use the real program, so everything fits, except for the digits.
  const helper = await home();
  await helper.click("[data-do=invite]");
  await until(helper, "link");
  const link = await helper.inputValue("#link");
  const fragment = link.split("#")[1];
  const detour = `(${spy})(); (${() => {
    const Socket = window.WebSocket;
    window.WebSocket = class extends Socket {
      constructor(url) {
        super(url.replace(/\/r\/[0-9a-f]{8}/, "/r/00000000"));
      }
    };
  }})();`;
  const falseHelper = await open(undefined, {
    before: `${detour} sessionStorage.setItem("link", ${JSON.stringify(JSON.stringify({ fragment, helper: true }))});`,
  });
  await until(falseHelper, "link");
  const other = await open(link, { before: detour });
  await known(other);
  await Promise.all([until(falseHelper, "code"), until(other, "type")]);
  const falsePerson = await open(link);
  await known(falsePerson);
  await Promise.all([until(helper, "code"), until(falsePerson, "type")]);

  // The real helper reads the real digits aloud, over the phone.
  const code = await helper.textContent("#code");
  assert.notEqual(code, await falseHelper.textContent("#code"), "this happens once in a million times");
  for (const tries of [2, 1]) {
    await other.fill("#typed", "");
    await other.fill("#typed", code);
    await sees(other, "#type-status", `Tries left: ${tries}`);
  }
  await other.fill("#typed", "");
  await other.fill("#typed", code);
  await until(other, "over");
  assert.equal(await title(other), "Three times the wrong digits");
  assert.equal(await live(other), 0);
  assert.equal((await traffic(falseHelper)).received, 0, "not one picture has left");
  assert.equal(await falseHelper.evaluate(() => document.querySelector("#screen").srcObject), null);
});

test("a phone can't share its screen, and says so", async () => {
  const helper = await home();
  await helper.click("[data-do=invite]");
  await until(helper, "link");
  const phone = await open(await helper.inputValue("#link"), {
    size: PHONE,
    before: () => {
      delete MediaDevices.prototype.getDisplayMedia;
      delete navigator.mediaDevices.getDisplayMedia;
    },
  });
  await until(phone, "phone");
  assert.equal(await phone.textContent("section:not([hidden]) h1"), "Open this link on the computer");
});

test("damaged links, newer links and old browsers are explained", async () => {
  const damaged = await open(`${server.url}#AQ`);
  await until(damaged, "over");
  assert.equal(await title(damaged), "This link is damaged");
  const newer = await open(`${server.url}#B${"A".repeat(46)}`);
  await until(newer, "over");
  assert.equal(await title(newer), "This page is too old for the link");
  await newer.click("section:not([hidden]) [data-do=home]");
  await until(newer, "home");
  const old = await open(server.url, { before: () => delete window.RTCRtpScriptTransform });
  await until(old, "old");
});

test("someone who doesn't want to share is not asked again", async () => {
  const helper = await home();
  await helper.click("[data-do=invite]");
  await until(helper, "link");
  const other = await open(await helper.inputValue("#link"), {
    before: declines,
  });
  await known(other);
  await other.waitForFunction(() => /Nothing was shared/.test(document.querySelector("#asked-status").textContent));
  assert.equal(await stage(other), "asked");
  // They change their mind, and the button is still there.
  await other.evaluate(() => (window.declined = false));
  await other.click("[data-do=screen]");
  await until(helper, "code");
});

test("networks that block direct ways are explained", async () => {
  const blind = `(${spy})(); (${() => {
    RTCPeerConnection.prototype.addIceCandidate = () => Promise.resolve();
  }})()`;
  const helper = await home({ before: blind });
  const { person: other } = await ring(helper, opener({ before: blind }));
  await Promise.all([until(helper, "over", 45_000), until(other, "over", 45_000)]);
  assert.equal(await title(helper), "Your networks don’t let you connect");
});

test("the settings say what is wrong, and stay", async () => {
  const page = await home();
  await page.click("[data-do=settings]");
  const problem = () => page.textContent("#settings-problem");
  await page.check("#relay");
  await page.click("#settings-form .main");
  assert.match(await problem(), /needs a server/);
  await page.fill("#turn", "relay1.expressturn.com:3478");
  await page.click("#settings-form .main");
  assert.match(await problem(), /username and a password/);
  await page.fill("#turn-user", "cat");
  await page.fill("#turn-pass", "nap");
  await page.press("#turn-pass", "Enter");
  assert.equal(await page.isVisible("#settings"), false);
  await page.reload();
  await until(page, "home");
  await page.click("[data-do=settings]");
  assert.equal(await page.inputValue("#turn"), "turn:relay1.expressturn.com:3478");
  assert.equal(await page.isChecked("#relay"), true);
  await page.click("#settings [data-do=close]");
  assert.equal(await page.isVisible("#settings"), false);
});

test("the page talks to nobody else, and tells the browser to be strict", async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  pages.push(page);
  const asked = [];
  page.on("request", (request) => asked.push(new URL(request.url()).origin));
  const answer = await page.goto(String(server.url));
  await until(page, "home");
  assert.deepEqual([...new Set(asked)], [server.url.origin]);
  const policy = answer.headers()["content-security-policy"];
  assert.match(policy, /^default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; /);
  assert.ok(!policy.includes("unsafe-inline") && !policy.includes("http"));
  // This site, and the small program on the same PC. Nothing else.
  assert.match(policy, /; connect-src 'self' ws:\/\/127\.0\.0\.1:47816; frame-src bloodviewer:; /);
  assert.equal(answer.headers()["referrer-policy"], "no-referrer");
  assert.equal(await page.evaluate(() => document.cookie), "");
  // The Microsoft Store has this address, too.
  assert.equal((await page.goto(`${server.url}privacy`)).status(), 200);
  assert.deepEqual(await page.$$eval("h1", (all) => all.map((title) => title.textContent)), ["Privacy", "Privacidad", "隐私"]);
  assert.deepEqual([...new Set(asked)], [server.url.origin]);
});

test("everything is said in three languages", async () => {
  // Every text in the program that looks like words for people.
  const source = ["app.js", "settings.js"].map((name) => readFileSync(new URL(`../web/${name}`, import.meta.url), "utf8")).join("\n");
  const code = source.replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
  const said = [...code.matchAll(/"((?:[A-Z“{][^"\n]*[ .…][^"\n]*)|Copied|Finished|Talk|Asked|Paused)"/g)].map(([, words]) => words);
  assert.ok(said.length > 50, `only ${said.length}`);
  const page = await home();
  const missing = await page.evaluate(async (said) => {
    const { change, t } = await import("./languages.js");
    const out = [];
    const holes = (words) => (words.match(/\{\d\}/g) ?? []).sort().join();
    for (const language of ["es", "zh"]) {
      change(language);
      for (const words of said) if (t(words, "{0}", "{1}", "{2}") === words || holes(t(words, "{0}", "{1}", "{2}")) !== holes(words)) out.push(`${language}: ${words}`);
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const words = walker.currentNode.data.trim();
        const free = walker.currentNode.parentElement.closest("noscript, #language, [data-key], [translate=no]");
        if (language === "zh" && !free && /[a-z]{2,}/i.test(words) && !/[\u4e00-\u9fff]/.test(words) && words !== "BloodViewer") out.push(`page, ${language}: ${words}`);
      }
    }
    return out;
  }, said);
  assert.deepEqual(missing, []);
  assert.deepEqual(page.problems, []);
});

test("everybody sees their own language, and can change it in the middle of a session", async () => {
  const helper = await home({ locale: "es-ES" });
  assert.equal(await helper.textContent("section:not([hidden]) h1"), "Ayuda a alguien con su ordenador");
  assert.equal(await helper.getAttribute("html", "lang"), "es");
  const { person: other } = await share(helper, opener({ locale: "zh-CN" }));
  assert.equal(await other.textContent("section:not([hidden]) h1"), "对方正在看你的屏幕");
  await helper.waitForFunction(() => /imágenes por segundo · directa$/.test(document.querySelector("#route").textContent));
  await other.selectOption("#language", "en");
  assert.equal(await other.textContent("section:not([hidden]) h1"), "Your helper sees your screen");
  assert.equal(await other.title(), "Sharing your screen – BloodViewer");
  await other.reload();
  await until(other, "home");
  assert.equal(await other.inputValue("#language"), "en", "the page remembers it");
  // A language that we don't have.
  assert.equal(await (await home({ locale: "fr-FR" })).textContent("section:not([hidden]) h1"), "Help someone with their computer");
});

test("a phone can look closer, and holds sideways", async () => {
  const helper = await home({ size: PHONE });
  await share(helper, open);
  const width = () => helper.evaluate(() => document.querySelector("#screen").getBoundingClientRect().width);
  assert.ok((await width()) <= PHONE.width);
  const heights = await helper.evaluate(() =>
    ["", "1920 × 1080"].map((words) => {
      document.querySelector("#route").textContent = words;
      return document.querySelector("#view").clientHeight;
    }),
  );
  assert.equal(heights[0], heights[1], "nothing jumps when the numbers come");
  await helper.click("#zoom-button");
  assert.ok((await width()) > 2 * PHONE.width);
  assert.ok(await helper.evaluate(() => document.querySelector("#view").scrollLeft > 0), "it starts in the middle");
  await helper.click("#zoom-button");
  assert.ok((await width()) <= PHONE.width);
  await helper.setViewportSize({ width: PHONE.height, height: PHONE.width });
  const { bar, view } = await helper.evaluate(() => {
    const box = (name) => document.querySelector(name).getBoundingClientRect().toJSON();
    return { bar: box("[data-for=watch] .bar"), view: box("#view") };
  });
  assert.ok(view.height === PHONE.width && bar.left >= view.right && bar.bottom <= PHONE.width, JSON.stringify({ bar, view }));
});

test("words can be read on their background", async () => {
  const page = await home();
  const colours = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(["back", "card", "head", "text", "soft", "edge", "button", "press"].map((name) => [name, style.getPropertyValue(`--${name}`).trim()]));
  });
  const light = (hex) => {
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (one, two) => {
    const [high, low] = [light(one), light(two)].sort((a, b) => b - a);
    return (high + 0.05) / (low + 0.05);
  };
  for (const under of ["back", "card"]) {
    for (const word of ["head", "text", "soft"]) assert.ok(contrast(colours[word], colours[under]) >= 4.5, `${word} on ${under}`);
    assert.ok(contrast(colours.edge, colours[under]) >= 3, `edge on ${under}`);
  }
  for (const under of ["button", "press"]) assert.ok(contrast("#ffffff", colours[under]) >= 4.5, `white on ${under}`);
  assert.ok(contrast(colours.back, colours.text) >= 4.5, "a pressed button");
});

test("nothing is cut off, from a small phone to a large screen, in any language", async () => {
  const page = await home();
  const names = await page.$$eval("section", (all) => all.map((section) => section.dataset.for));
  for (const language of ["en", "es", "zh"]) {
    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      if (await page.isVisible("#language")) await page.selectOption("#language", language);
      for (const name of names) {
        const wide = await page.evaluate((name) => {
          document.body.dataset.stage = name;
          for (const section of document.querySelectorAll("section")) section.hidden = section.dataset.for !== name;
          document.querySelector("#code").innerHTML = document.querySelector("#cells").innerHTML = [..."888"].map((d) => `<span>${d}</span>`).join("").replace(/^(.*)$/, "$1<span class=gap> </span>$1");
          for (const part of document.querySelectorAll("#clicks > *, #may-i, #other-screen")) part.hidden = false;
          document.querySelector("#watch").toggleAttribute("data-clicks");
          const small = [...document.querySelectorAll("button, select")].filter((button) => button.offsetParent && button.offsetHeight < 48);
          return [document.documentElement.scrollWidth - innerWidth, small.length];
        }, name);
        assert.deepEqual([Math.max(0, wide[0]), wide[1]], [0, 0], `${name} at ${width}, ${language}`);
      }
      await page.evaluate(() => (document.body.dataset.stage = "home"));
    }
  }
});

/** Notes every line that isn't locked in the very next moment after it came into being. */
const strict = () => {
  window.unlocked = [];
  const Call = window.RTCPeerConnection;
  for (const name of ["addTransceiver", "setRemoteDescription"]) {
    const original = Call.prototype[name];
    Call.prototype[name] = function (...words) {
      const result = original.apply(this, words);
      const look = () => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
          for (const { sender, receiver } of this.getTransceivers()) {
            if (!sender.transform) window.unlocked.push(`${receiver.track.kind} out`);
            if (!receiver.transform) window.unlocked.push(`${receiver.track.kind} in`);
          }
        };
        port2.postMessage(null);
      };
      if (name === "addTransceiver") look();
      else result.then(look);
      return result;
    };
  }
};

// Chromium decides in this moment, and never tells. Up to version 158, it doesn't change its mind either.
test("no frame can pass around the encryption, not even in the first moment", { skip: isFirefox }, async () => {
  const before = `(${spy})(); (${strict})();`;
  const helper = await home({ before });
  await share(helper, opener({ before }));
  for (const page of pages) {
    assert.deepEqual(await page.evaluate(() => window.unlocked), []);
    assert.equal(await page.evaluate(() => window.seen.calls.at(-1).getConfiguration().encodedInsertableStreams), true);
  }
});

test("what leaves the browser of the person is no picture for anybody without the keys", { skip: isFirefox }, async () => {
  // This helper's browser takes part, but skips the decryption, and lets everything pass.
  const deaf = () => {
    Object.defineProperty(RTCRtpReceiver.prototype, "transform", { set() {}, get: () => null });
    const Call = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Call {
      constructor(config) {
        super({ ...config, encodedInsertableStreams: false });
      }
    };
  };
  const helper = await home({ before: `(${spy})(); (${deaf})();` });
  const { person: other, code } = await meet(helper, open);
  await other.fill("#typed", code);
  await until(other, "sharing");
  await helper.waitForTimeout(3_000);
  const { received, decoded } = await traffic(helper);
  assert.ok(received > 20_000, `only ${received} bytes came`);
  assert.equal(decoded, 0, "an encrypted frame was shown");
});
