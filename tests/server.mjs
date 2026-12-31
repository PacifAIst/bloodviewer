// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Runs the page and the room on this computer, as Cloudflare would: the page in Pages, the room in a Worker of its own,
// and web/_worker.js in between.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** A key and a certificate for one run. The browsers of the test are told to believe it. */
export function secure(address = "IP:127.0.0.1") {
  const folder = mkdtempSync(join(tmpdir(), "bloodviewer-"));
  const [key, certificate] = ["key.pem", "certificate.pem"].map((name) => join(folder, name));
  const wish = "req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 2 -subj /CN=lab -addext";
  // Git for Windows would take "/CN=lab" for a folder.
  const env = { ...process.env, MSYS_NO_PATHCONV: "1" };
  execFileSync("openssl", [...wish.split(" "), `subjectAltName=${address}`, "-keyout", key, "-out", certificate], { stdio: "ignore", env });
  return { key: readFileSync(key, "utf8"), certificate: readFileSync(certificate, "utf8") };
}

export async function serve({ host = "127.0.0.1", port = 0, tls = "TLSv1.3", vars = {}, https } = {}) {
  const both = { compatibilityDate: "2026-12-01", modulesRoot: at(".") };
  const options = convertV4MiniflareOptions({
    host,
    port,
    cf: { tlsVersion: tls },
    // For browsers that insist on a secure address.
    ...(https && { https: true, httpsKey: https.key, httpsCert: https.certificate }),
    workers: [
      {
        ...both,
        name: "page",
        modules: [{ type: "ESModule", path: at("dist/_worker.js") }],
        serviceBindings: { ROOMS: "rooms" },
        assets: { directory: at("dist"), routerConfig: { has_user_worker: true, static_routing: { user_worker: ["/r/*"] } } },
      },
      {
        ...both,
        name: "rooms",
        modules: [{ type: "ESModule", path: at("signal/room.js") }],
        durableObjects: { ROOM: { className: "Room", useSQLite: true } },
        bindings: vars,
      },
    ],
  });
  const server = new Miniflare(options);
  const url = await server.ready;
  return { url, stop: () => server.dispose() };
}
