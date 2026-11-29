// FOR TESTS ONLY (vitest setupFiles, see vitest.config.ts). Runs in every test process before
// the test file is loaded, outside every test and hook timeout.
//
// Why: vitest runs each test file in its own process, and a new process does a lot of work the
// first time each library is used:
//   - the first Fastify() loads its schema compilers (Ajv, fast-json-stringify: 114 modules),
//     about 0.45 s on an idle machine; the second call takes 1 ms;
//   - the first logger loads pino; the first inject() loads light-my-request;
//   - the first fetch() starts Node's HTTP client; the first WebSocket does the same for ws.
// Without this file all of that happened inside whichever test came first in a file, counted
// against that test's 5 seconds. Alone it is under a second. With every test process starting
// at once on a busy machine it was measured at 3.9 s for Fastify() alone, and those first tests
// timed out although nothing was wrong with them.
//
// So the one-time work is done here, where it belongs: process start-up, not a test. It uses
// the libraries only. No application module is imported, so every test file still loads the
// server code fresh.
import { once } from "node:events";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { expect } from "vitest";

/** True for a test file that imports the server (app.js): only those start one. */
function startsTheServer(testFile: string | undefined): boolean {
  if (testFile === undefined) return true;
  return /from "(?:\.\.?\/)+(?:src\/)?app\.js"/.test(readFileSync(testFile, "utf8"));
}

async function warmUp(): Promise<void> {
  // Imported here, not at the top: loading these is part of the cost, and most test files
  // (the pure unit tests) never need them.
  const { default: Fastify } = await import("fastify");
  const { default: websocket } = await import("@fastify/websocket");
  const { WebSocket } = await import("ws");

  const app = Fastify({ logger: { stream: { write: () => {} } } });
  await app.register(websocket);
  app.post("/warm-up", async (_request, reply) => reply.code(201).send({ ok: true }));
  app.get("/warm-up/ws", { websocket: true }, (socket) => {
    socket.on("message", () => socket.close(1000));
  });

  await app.inject({ method: "POST", url: "/warm-up" });

  // Loopback only, on a free port, like the tests themselves.
  await app.listen({ port: 0, host: "127.0.0.1" });
  const { port } = app.server.address() as AddressInfo;
  await (await fetch(`http://127.0.0.1:${port}/warm-up`, { method: "POST" })).json();

  const socket = new WebSocket(`ws://127.0.0.1:${port}/warm-up/ws`);
  await once(socket, "open");
  socket.send("{}");
  await once(socket, "close");

  await app.close();
}

if (startsTheServer(expect.getState().testPath)) await warmUp();
