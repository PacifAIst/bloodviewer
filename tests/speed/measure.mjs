// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only
//
//     RUSTFLAGS='--cfg getrandom_backend="custom"' cargo build --release --target wasm32-unknown-unknown
//     node measure.mjs target/wasm32-unknown-unknown/release/speed.wasm
import { appendFileSync, readFileSync } from "node:fs";
import { cpus } from "node:os";
import { gzipSync } from "node:zlib";

const file = readFileSync(process.argv[2]);
const say = (line) => { console.log(line); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n\n"); };
const { instance } = await WebAssembly.instantiate(file);
const { rounds, frames } = instance.exports;
const time = (work) => { work(); const start = performance.now(); work(); return performance.now() - start; };

say(`Processor: ${cpus()[0].model}`);
say(`Size with everything: ${(file.length / 1024).toFixed(0)} KB, compressed ${(gzipSync(file).length / 1024).toFixed(0)} KB`);
const round = time(() => rounds(100)) / 100;
say(`One key round, both sides together: ${round.toFixed(2)} ms`);
let slowest = Infinity;
for (const [what, size] of [["a click", 16], ["a small picture", 4096], ["a picture at 8 Mbit/s and 60 per second", 16667], ["a large picture", 200_000]]) {
  const times = Math.ceil(40_000_000 / (size + 200));
  const ms = time(() => frames(times, size));
  const speed = (times * size * 8) / ms / 1e6; // Gbit/s for sealing and opening together
  say(`${what}, ${size} bytes: ${((ms / times) * 1000).toFixed(1)} µs to seal and open, ${speed.toFixed(2)} Gbit/s`);
  if (size > 10_000) slowest = Math.min(slowest, speed);
}
// Far below what we measure, and far above the 0.05 Gbit/s that even a wild 4K screen needs.
if (round > 20 || slowest < 0.3) { say("❌ Too slow"); process.exitCode = 1; }
