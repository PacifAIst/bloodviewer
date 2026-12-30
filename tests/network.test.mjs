// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Sessions between two real networks, each behind its own router. Needs Linux, root and coturn. The helper (a) has
// Wi-Fi and mobile data, like a phone. The person (b) sits at home.
import assert from "node:assert/strict";
import { after, afterEach, before, describe, test } from "node:test";
import { flowing, launch, person, ring, spy, stage, traffic, until } from "./browser.mjs";
import { build, ORIGIN, possible, STUN, TURN } from "./lab.mjs";

/** The lab has a STUN server of its own. */
const near = `(${spy})(); (${(stun) => {
  const Call = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Call {
    constructor(config) {
      const iceServers = config.iceServers.map((one) => (String(one.urls).startsWith("stun:") ? { urls: stun } : one));
      super({ ...config, iceServers });
    }
  };
}})(${JSON.stringify(STUN)})`;

/** Where the session goes: the own address and the other one, as this side sees them. */
const way = (page) =>
  page.evaluate(async () => {
    const stats = await window.seen.calls.at(-1).getStats();
    const transport = [...stats.values()].find((entry) => entry.type === "transport");
    const pair = stats.get(transport.selectedCandidatePairId);
    const end = ({ candidateType, address }) => `${candidateType} ${address}`;
    return [end(stats.get(pair.localCandidateId)), end(stats.get(pair.remoteCandidateId))];
  });

/** Every address that this side has learned about the other one. */
const learned = (page) =>
  page.evaluate(async () => {
    const stats = [...(await window.seen.calls.at(-1).getStats()).values()];
    return stats.filter((entry) => entry.type === "remote-candidate").map((entry) => entry.address);
  });

/** Waits until new pictures arrive, and returns how many seconds that took. */
async function picture(helper, patience = 45) {
  const start = Date.now();
  let [last, steady] = [(await traffic(helper)).decoded, 0];
  while (steady < 4) {
    assert.ok(Date.now() - start < patience * 1_000, "the picture did not come back");
    await helper.waitForTimeout(250);
    const now = (await traffic(helper)).decoded;
    steady = now > last ? steady + 1 : 0;
    last = now;
  }
  return (Date.now() - start) / 1_000;
}

async function settle(page, { turn, relay }) {
  if (!turn) return;
  await page.click("[data-do=settings]");
  await page.fill("#turn", turn);
  await page.fill("#turn-user", TURN.user);
  await page.fill("#turn-pass", TURN.password);
  if (relay) await page.check("#relay");
  await page.click("#settings-form .main");
}

for (const strict of [false, true]) {
  describe(strict ? "with strict routers" : "with ordinary routers", { skip: !possible() }, () => {
    let lab, homes, pages;
    before(async () => {
      lab = await build({ strict });
      homes = await Promise.all(["a", "b"].map((home) => {
        const { args, executablePath } = lab.browser(home);
        return launch(args, executablePath);
      }));
    });
    afterEach(() => Promise.all((pages ?? []).map((page) => page.context().close())));
    after(async () => {
      await Promise.all(homes.map((home) => home.close()));
      lab.stop();
    });

    async function start(ofHelper = {}) {
      const helper = await person(homes[0], ORIGIN, { before: near });
      pages = [helper];
      await until(helper, "home");
      await settle(helper, ofHelper);
      const { person: other } = await ring(helper, async (link) => {
        const page = await person(homes[1], link, { before: near });
        pages.push(page);
        return page;
      });
      return [helper, other];
    }
    async function session(ofHelper) {
      const [helper, other] = await start(ofHelper);
      await Promise.all([until(helper, "code", 40_000), until(other, "type", 40_000)]);
      await other.fill("#typed", await helper.textContent("#code"));
      await until(helper, "watch");
      await flowing(helper);
      return [helper, other];
    }

    if (strict) {
      test("a direct way is impossible, and the page says so", async () => {
        const [helper, other] = await start();
        await Promise.all([until(helper, "over", 45_000), until(other, "over", 45_000)]);
        assert.equal(await helper.textContent("#over-title"), "Your networks don’t let you connect");
      });

      test("a TURN server on one side is enough", async () => {
        const [helper, other] = await session({ turn: TURN.address });
        assert.match((await way(helper))[0], /203\.0\.113\.10/, "everything goes through the TURN server");
        await helper.waitForFunction(() => document.querySelector("#route").textContent.endsWith("through your TURN server"));
        assert.equal(await stage(other), "sharing");
      });
      return;
    }

    test("two homes find each other directly", async () => {
      const [helper, other] = await session();
      assert.deepEqual(await way(helper), ["srflx 203.0.113.21", "srflx 203.0.113.31"]);
      assert.deepEqual(await way(other), ["srflx 203.0.113.31", "srflx 203.0.113.21"]);
    });

    test("nobody learns the internet address of someone who hides it", async () => {
      const [helper, other] = await session({ turn: TURN.address, relay: true });
      const addresses = await learned(other);
      assert.ok(addresses.length > 0 && addresses.every((address) => address === "203.0.113.10"), String(addresses));
      assert.match((await way(helper))[0], /^relay/);
    });

    test("the test of the TURN server tells what is wrong", async () => {
      const page = await person(homes[0], ORIGIN);
      pages = [page];
      await until(page, "home");
      await page.click("[data-do=settings]");
      for (const [turn, password, answer] of [
        [TURN.address, TURN.password, "Works."],
        [TURN.address, "wrong", "Wrong username or password."],
        ["turn:203.0.113.99:3478?transport=udp", TURN.password, "No answer from this server."],
      ]) {
        await page.fill("#turn", turn);
        await page.fill("#turn-user", TURN.user);
        await page.fill("#turn-pass", password);
        await page.click("[data-do=test]");
        await page.waitForFunction((answer) => document.querySelector("#test-result").textContent === answer, answer, { timeout: 9_000 });
      }
    });

    test("a session survives an unplugged router", async () => {
      const [helper, other] = await session();
      lab.cable("home2", "down");
      await helper.waitForTimeout(9_000);
      for (const [page, place] of [[helper, "#watch-status"], [other, "#sharing-status"]]) {
        assert.equal(await page.textContent(place), "The connection is lost. Looking for a new way…");
      }
      lab.cable("home2", "up");
      console.log(`# back ${(await picture(helper)).toFixed(1)} s after the cable`);
      await helper.waitForFunction(() => document.querySelector("#watch-status").textContent === "", null, { timeout: 5_000 });
    });

    // This one comes last, because the Wi-Fi stays off.
    test("a helper walks out of the Wi-Fi", async () => {
      const [helper] = await session();
      lab.leaveWifi();
      console.log(`# back ${(await picture(helper)).toFixed(1)} s after leaving the Wi-Fi`);
      assert.deepEqual(await way(helper), ["srflx 203.0.113.22", "srflx 203.0.113.31"]);
    });
  });
}
