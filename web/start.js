// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// A new version reaches Cloudflare's computers one after the other. For some seconds, a browser can get files of two
// versions that don't fit together. Then the page would stand there and do nothing. So it tries again.
const PLACE = "tries";
const MOST = 3;
const AGAIN_MS = 2_000;

// The first address of this page. The small program only knows the new one. The link in the address comes along, and
// still no server gets to see it.
if (location.hostname === "bloodviewer.pages.dev") location.replace(`https://bloodviewer.com${location.pathname}${location.hash}`);
else import("./app.js").then(
  () => sessionStorage.removeItem(PLACE),
  (error) => {
    console.error(error);
    const tries = Number(sessionStorage.getItem(PLACE)) + 1;
    if (tries > MOST) return;
    sessionStorage.setItem(PLACE, tries);
    // The link is still in the address, because nobody has read it yet.
    setTimeout(() => location.reload(), AGAIN_MS);
  },
);
