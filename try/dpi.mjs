import { execFileSync } from "node:child_process"; import { start, page, sleep, move } from "./lib.mjs";
const ps = (...w) => execFileSync("pwsh", ["-NoProfile", "-File", ...w], { encoding: "utf8" }).trim();
for (const percent of [100, 125, 150, 175]) {
  console.log("TRY scale", percent, ps("try/scale.ps1", "-Percent", String(percent))); await sleep(3000);
  const app = start(process.argv[2]); await sleep(900); const s = await page(); const hello = s.news[0][1];
  console.log("TRY screens", JSON.stringify(hello), "width", hello[6] + 256 * hello[7], "height", hello[8] + 256 * hello[9]);
  for (const [fx, fy] of [[0, 0], [0.25, 0.25], [0.5, 0.5], [0.75, 0.9], [1, 1]]) { s.write(move(Math.round(fx * 65535), Math.round(fy * 65535))); await sleep(400); const [x, y, w, h, dpi] = JSON.parse(ps("try/where.ps1")); console.log("TRY", percent, "asked", fx, fy, "=", Math.round(fx * (w - 1)), Math.round(fy * (h - 1)), "is", x, y, "of", w, h, "dpi", dpi, "news", JSON.stringify(s.news.slice(1).map(([, m]) => m))); }
  s.destroy(); app.kill(); await sleep(500);
}
process.exit(0);
