// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// The page and the handshake server inside the lab's network.
import { secure, serve } from "./server.mjs";

await serve({ host: "0.0.0.0", port: Number(process.argv[2]), https: secure("IP:203.0.113.10") });
console.log("ready");
