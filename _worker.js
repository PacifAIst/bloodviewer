// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Runs at Cloudflare, only for addresses that begin with /r/ (see _routes.json), and hands them to the room in
// signal/room.js. So the page never has to talk to a second address.
export default {
  fetch: (request, env) => env.ROOMS.fetch(request),
};
