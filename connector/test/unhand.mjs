// Copyright (C) 2027 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only
//
// Unhand (github.com/PacifAIst/unhand) protects people from strangers who move their mouse, by taking the PC offline. It
// has to notice ours like any other, or a stranger could use BloodViewer to get around it. Takes the PC offline for some
// seconds. Run it as administrator.
//     node unhand.mjs path/to/bloodviewer.exe path/to/unhand.exe
import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import net from "node:net";
import { system } from "./system.mjs";

const [ours, guard] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const must = (ok, what) => { console.log(`${ok ? "✅" : "❌"} ${what}`); if (!ok) process.exitCode = 1; };

// The address is looked up while there is still somebody to ask.
const { address } = await lookup("example.com", 4);
/** A connection to the outside. `asks` tells whether it still works. */
function outside() {
  const line = net.connect(80, address);
  line.on("error", () => {});
  return {
    asks: () => new Promise((done) => {
      const over = setTimeout(() => done(false), 5000);
      line.once("data", () => { clearTimeout(over); done(true); });
      line.once("close", () => { clearTimeout(over); done(false); });
      line.write("HEAD / HTTP/1.1\r\nHost: example.com\r\n\r\n");
    }),
  };
}

const unhand = spawn(guard, { stdio: "ignore" });
const program = spawn(ours, { stdio: "ignore" });
try {
  await sleep(5000);
  must(unhand.exitCode === null, "Unhand is on guard");
  const open = outside();
  must(await open.asks(), "The PC is online");

  // Only looking is no reason for an alarm. The program is there, and our page is connected to it.
  const page = new WebSocket("ws://127.0.0.1:47816/3", { headers: { origin: "https://bloodviewer.com" } });
  page.binaryType = "arraybuffer";
  const heard = [];
  await new Promise((done, failed) => { page.onmessage = ({ data }) => { heard.push(new Uint8Array(data)); done(); }; page.onerror = failed; });
  const here = setInterval(() => page.send(Uint8Array.of(0)), 1000);
  await sleep(3000);
  must(await open.asks(), "The program alone is no alarm");

  const before = system.pointer();
  for (let i = 1; i <= 40; i++) { page.send(Uint8Array.of(1, 0, i, 4 * i, i, 4 * i)); await sleep(20); }
  await sleep(2500);
  must(system.pointer().join() !== before.join(), "The helper has moved the mouse");
  must(!(await open.asks()), "Unhand has noticed it: the open connection is dead");
  must(!(await outside().asks()), "And nobody can open a new one");
  must(page.readyState === WebSocket.OPEN && heard.length > 1, "The page can still reach the program on the same PC, so \"Stop\" works");
  clearInterval(here);
  page.close();
  await new Promise((done) => { if (program.exitCode !== null) done(); program.once("exit", done); setTimeout(done, 5000); });
  must(program.exitCode === 0, "And it stops");
} finally {
  program.kill();
  unhand.kill();
}
await sleep(1500);
must(await outside().asks(), "Without Unhand, the PC is online again");
process.exit();
