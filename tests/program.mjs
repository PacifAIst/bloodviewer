// Copyright (C) 2026 Manuel Herrador Muñoz
// SPDX-License-Identifier: AGPL-3.0-only

// Stands in for the small program that moves the mouse, and writes down what the page asks of it. The real one is
// tested on each system: connector/test.
import { WebSocketServer } from "ws";

const PORT = 47816;
const NAMES = ["here", "move", "button", "wheel", "key", "letter", "let go", "forget"];

/**
 * `system`: 0 Windows, 1 Mac, 2 Linux, 3 Linux that doesn't show the hand of the person. `pause`: how many milliseconds it
 * needs for a wish. `old`: it speaks another version.
 */
export async function program({ screens = [[0, 1920, 1080]], system = 0, pause = 0, old = false } = {}) {
  const server = new WebSocketServer({ host: "127.0.0.1", port: PORT });
  await new Promise((resolve, reject) => server.once("listening", resolve).once("error", reject));
  let page = null;
  const it = {
    gone: false,
    /** Everything but the signs of life, as `["button", 0, 1]`. */
    heard: [],
    alive: 0,
    /** How many wishes it has that aren't done, and the most that it ever had. */
    waiting: 0,
    most: 0,
    met: new Promise((resolve) =>
      server.on("connection", (socket, { headers, url }) => {
        page = socket;
        it.origin = headers.origin;
        it.address = url;
        const done = (count) => {
          it.waiting -= count;
          for (; count > 0; count -= 200) socket.send(Buffer.from([7, Math.min(count, 200)]));
        };
        if (old) {
          socket.send(Buffer.from([8]), () => socket.terminate());
          return resolve();
        }
        socket.on("message", (data) => {
          const [kind] = data;
          if (kind === 0) return it.alive++;
          const read = {
            1: () => [data[1], data.readUInt16LE(2), data.readUInt16LE(4)],
            2: () => [data[1], data[2]],
            3: () => [data.readInt16LE(1), data.readInt16LE(3)],
            4: () => [data[1], data[2]],
            5: () => [String.fromCodePoint(data.readUInt32LE(1))],
            6: () => [],
            7: () => [],
          }[kind];
          it.heard.push([NAMES[kind], ...read()]);
          if (kind === 7) return done(it.waiting);
          it.most = Math.max(it.most, (it.waiting += 1));
          if (!pause) done(1);
        });
        const work = setInterval(() => pause && it.waiting && done(1), pause || 1_000);
        socket.on("close", () => {
          clearInterval(work);
          it.gone = true;
        });
        resolve();
      }),
    ),
    yes() {
      const hello = Buffer.alloc(2 + 8 * screens.length);
      hello[0] = 1;
      hello[1] = system;
      for (const [at, [number, width, height]] of screens.entries()) {
        hello.writeUInt32LE(number, 2 + 8 * at);
        hello.writeUInt16LE(width, 6 + 8 * at);
        hello.writeUInt16LE(height, 8 + 8 * at);
      }
      page.send(hello);
    },
    /**
     * 2: the person moves the mouse. 3: not any more. 4: a protected window. 5: the system asks. 6: the system never
     * lets us.
     */
    say: (what) => page.send(Buffer.from([what])),
    of: (name) => it.heard.filter(([kind]) => kind === name).map(([, ...more]) => more),
    /** All that was typed, in one piece. */
    text: () => it.of("letter").join(""),
    forget: () => it.heard.splice(0),
    async stop() {
      page?.terminate();
      await new Promise((resolve) => server.close(resolve));
    },
  };
  return it;
}
