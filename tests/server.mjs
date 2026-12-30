// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Runs the page and the room on this computer, as Cloudflare would: the page in Pages, the room in a Worker of its own,
// and web/_worker.js in between.
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));

export async function serve({ host = "127.0.0.1", port = 0, tls = "TLSv1.3", vars = {}, https } = {}) {
  const both = { compatibilityDate: "2026-12-01", modulesRoot: at(".") };
  const options = convertV4MiniflareOptions({
    host,
    port,
    cf: { tlsVersion: tls },
    // A key and a certificate, for browsers that insist on a secure address.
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
