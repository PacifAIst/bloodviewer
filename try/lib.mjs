import net from "node:net";
import { spawn, execFileSync } from "node:child_process";
import crypto from "node:crypto";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const request = (origin = "https://bloodviewer.com", host = "127.0.0.1:47816") => `GET /2 HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${origin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`;
export function frame(body, { mask = crypto.randomBytes(4), op = 0x82 } = {}) {
  const b = Buffer.from(body); const out = Buffer.alloc(6 + b.length);
  out[0] = op; out[1] = 0x80 | b.length; mask.copy(out, 2); for (let i = 0; i < b.length; i++) out[6 + i] = b[i] ^ mask[i & 3];
  return out;
}
export function start(exe, words = [], env = {}) {
  const child = spawn(exe, words, { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, ...env } });
  child.errors = ""; child.stderr.on("data", (d) => (child.errors += d));
  child.ended = new Promise((r) => child.on("exit", (code, signal) => { child.code = code ?? signal; child.at = performance.now(); r(child.code); }));
  return child;
}
/** Connects as our page would. Resolves with the socket once the program says "go ahead". */
export function page({ timeout = 5000, first = true } = {}) {
  return new Promise((done, failed) => {
    const s = net.connect(47816, "127.0.0.1"); let got = Buffer.alloc(0); let open = false;
    s.news = []; s.setNoDelay(true);
    const t = setTimeout(() => { s.destroy(); failed(new Error("nobody let us in")); }, timeout);
    s.on("connect", () => s.write(request()));
    s.on("data", (d) => {
      got = Buffer.concat([got, d]);
      if (!open) { const at = got.indexOf("\r\n\r\n"); if (at < 0) return; if (!got.toString("latin1").startsWith("HTTP/1.1 101")) { clearTimeout(t); s.destroy(); return failed(new Error(got.toString("latin1").split("\r\n")[0])); } open = true; got = got.subarray(at + 4); }
      while (got.length >= 2 && got.length >= 2 + got[1]) { const m = [...got.subarray(2, 2 + got[1])]; got = got.subarray(2 + got[1]); s.news.push([performance.now(), m]); if (m[0] === 1) { clearTimeout(t); done(s); } }
    });
    s.on("error", (e) => { clearTimeout(t); s.failed = e; failed(e); }); s.on("close", () => { clearTimeout(t); s.gone = performance.now(); failed(new Error("closed")); });
  });
}
export const letter = (code) => frame([5, code & 255, (code >> 8) & 255, (code >> 16) & 255, 0]);
export const move = (x, y, screen = 0) => frame([1, screen, x & 255, x >> 8, y & 255, y >> 8]);
export const within = (p, ms) => Promise.race([p, sleep(ms).then(() => "too late")]);
