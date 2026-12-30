// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// The page and the handshake server inside the lab's network.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "./server.mjs";

// A certificate for this one run. The browsers of the lab are told to believe it.
const folder = mkdtempSync(join(tmpdir(), "bloodviewer-"));
const [key, certificate] = ["key.pem", "certificate.pem"].map((name) => join(folder, name));
const wish = "req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=lab -addext subjectAltName=IP:203.0.113.10";
execFileSync("openssl", [...wish.split(" "), "-keyout", key, "-out", certificate], { stdio: "ignore" });
const https = { key: readFileSync(key, "utf8"), certificate: readFileSync(certificate, "utf8") };

await serve({ host: "0.0.0.0", port: Number(process.argv[2]), https });
console.log("ready");
