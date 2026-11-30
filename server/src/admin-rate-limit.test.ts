import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp, type AppOptions } from "./app.js";
import { ADMIN_FAILED_AUTH_LIMIT } from "./config.js";

// The admin routes count requests with a wrong or missing token per IP address. After 10 in 15
// minutes, every admin request from that address gets 429 until the window has passed. Requests
// with the right token are never counted. The clock is fixed; the requests are real HTTP.

const TOKEN = "admin-token-for-tests-0123456789";
const WRONG = "wrong-admin-token-0123456789-abcdef";
const MINUTE = 60 * 1000;
const START = new Date("2026-11-30T10:00:00.000Z");

let app: FastifyInstance | undefined;
let url: string;
let logLines: string[];

async function start(options: AppOptions = {}): Promise<void> {
  // Only the clock is faked: the server reads the time of each request from it.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  logLines = [];
  const server = await buildApp({
    adminToken: TOKEN,
    logStream: { write: (line) => void logLines.push(line) },
    ...options,
  });
  app = server;
  await server.listen({ port: 0, host: "127.0.0.1" });
  url = `http://127.0.0.1:${(server.server.address() as AddressInfo).port}`;
}

afterEach(async () => {
  await app?.close();
  app = undefined;
  vi.useRealTimers();
});

interface Call {
  token?: string | null;
  forwardedFor?: string;
  path?: string;
  method?: string;
}

/** One admin request. `token: null` sends no Authorization header at all. */
function call({ token = TOKEN, forwardedFor, path = "/admin/reports", method = "GET" }: Call = {}): Promise<Response> {
  return fetch(`${url}${path}`, {
    method,
    headers: {
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      ...(forwardedFor === undefined ? {} : { "x-forwarded-for": forwardedFor }),
    },
  });
}

const status = async (options?: Call): Promise<number> => (await call(options)).status;
const advance = (ms: number): void => void vi.setSystemTime(new Date(Date.now() + ms));
const events = (): unknown[] => logLines.map((line) => (JSON.parse(line) as { event?: unknown }).event);

describe("the limit on wrong admin tokens", () => {
  it("is 10 per 15 minutes by default", () => {
    expect(ADMIN_FAILED_AUTH_LIMIT).toEqual({ max: 10, windowMs: 15 * MINUTE });
  });

  it("ten wrong tokens get 401; from then on every admin request from that address gets 429", async () => {
    await start();
    for (let i = 0; i < 10; i++) expect(await status({ token: WRONG })).toBe(401);

    const refused = await call({ token: WRONG });
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: "rate_limited" });
    expect(refused.headers.get("retry-after")).toBe(String(15 * 60));

    // The token is not even looked at any more: guessing cannot go on, and the answer does not
    // say whether a guess was right.
    expect(await status({ token: TOKEN })).toBe(429);
    expect(await status({ token: TOKEN, path: "/admin/accounts/x/unsuspend", method: "POST" })).toBe(429);
    expect(await status({ token: null })).toBe(429);
  });

  it("a missing token, and a header that is not a Bearer token, count like a wrong one", async () => {
    await start({ adminFailedAuthLimit: { max: 3, windowMs: 15 * MINUTE } });
    expect(await status({ token: null })).toBe(401);
    expect((await fetch(`${url}/admin/reports`, { headers: { authorization: `Basic ${TOKEN}` } })).status).toBe(401);
    expect(await status({ token: "" })).toBe(401);
    expect(await status({ token: WRONG })).toBe(429);
  });

  it("requests with the right token are never counted, however many", async () => {
    await start();
    for (let i = 0; i < 40; i++) expect(await status()).toBe(200);
    // Nine wrong ones in between: still under the limit, and the right token still works.
    for (let i = 0; i < 9; i++) expect(await status({ token: WRONG })).toBe(401);
    for (let i = 0; i < 40; i++) expect(await status()).toBe(200);
    // The tenth wrong one is still answered 401, and uses up the limit.
    expect(await status({ token: WRONG })).toBe(401);
    expect(await status()).toBe(429);
  });

  it("the window slides: 15 minutes after the first wrong token the address may try again", async () => {
    await start();
    expect(await status({ token: WRONG })).toBe(401); // 10:00
    advance(5 * MINUTE);
    for (let i = 0; i < 9; i++) expect(await status({ token: WRONG })).toBe(401); // 10:05
    expect(await status()).toBe(429);

    advance(10 * MINUTE - 1000); // 10:14:59: the first one is still inside the window
    const refused = await call();
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("1");

    advance(1000); // 10:15:00: nine left in the window
    expect(await status()).toBe(200);
    // One more wrong token fills the window again, until the nine from 10:05 expire.
    expect(await status({ token: WRONG })).toBe(401);
    expect(await status()).toBe(429);
    advance(5 * MINUTE);
    expect(await status()).toBe(200);
  });

  it("refused requests are not counted: the block ends although the caller keeps trying", async () => {
    await start({ adminFailedAuthLimit: { max: 2, windowMs: 15 * MINUTE } });
    expect(await status({ token: WRONG })).toBe(401);
    expect(await status({ token: WRONG })).toBe(401);
    for (let i = 0; i < 20; i++) {
      advance(30 * 1000);
      expect(await status({ token: WRONG })).toBe(429);
    }
    advance(5 * MINUTE);
    expect(await status()).toBe(200);
  });

  it("the rest of the server is not affected for a limited address", async () => {
    await start({ adminFailedAuthLimit: { max: 1, windowMs: 15 * MINUTE } });
    expect(await status({ token: WRONG })).toBe(401);
    expect(await status()).toBe(429);

    expect((await fetch(`${url}/healthz`)).status).toBe(200);
    expect((await fetch(`${url}/v1/accounts`, { method: "POST" })).status).toBe(201);
    expect((await fetch(`${url}/nothing-here`)).status).toBe(404);
  });

  it("logs each refusal without the address, the token or the path", async () => {
    await start({ adminFailedAuthLimit: { max: 1, windowMs: 15 * MINUTE }, trustProxy: true });
    await call({ token: WRONG, forwardedFor: "203.0.113.5" });
    await call({ token: WRONG, forwardedFor: "203.0.113.5", path: "/admin/reports?status=open" });

    expect(events().filter((event) => event === "admin_unauthorized")).toHaveLength(1);
    expect(events().filter((event) => event === "admin_rate_limited")).toHaveLength(1);
    const everything = logLines.join("\n");
    expect(everything).not.toContain("203.0.113.5");
    expect(everything).not.toContain(WRONG);
    expect(everything).not.toContain("/admin/reports");
    // The server's own "listening at" line names its own address, so only the admin lines are
    // checked for the address of the connection.
    const adminLines = logLines.filter((line) => line.includes('"admin_')).join("\n");
    expect(adminLines).not.toContain("127.0.0.1");
    const limited = logLines.map((line) => JSON.parse(line) as Record<string, unknown>).find((entry) => entry["event"] === "admin_rate_limited");
    expect(Object.keys(limited ?? {}).sort()).toEqual(["event", "hostname", "level", "pid", "time"]);
  });
});

describe("the limit is per client address, behind the platform's proxy", () => {
  const A = "203.0.113.5";
  const B = "198.51.100.7";
  const options = { trustProxy: true, adminFailedAuthLimit: { max: 3, windowMs: 15 * MINUTE } };

  it("one address being limited does not limit another", async () => {
    await start(options);
    for (let i = 0; i < 3; i++) expect(await status({ token: WRONG, forwardedFor: A })).toBe(401);
    expect(await status({ forwardedFor: A })).toBe(429);

    expect(await status({ forwardedFor: B })).toBe(200);
    expect(await status({ token: WRONG, forwardedFor: B })).toBe(401);
    expect(await status({ forwardedFor: B })).toBe(200);
  });

  it("the address is the one the proxy appended: a made-up first entry does not give a fresh start", async () => {
    await start(options);
    // The attacker sends a different "X-Forwarded-For: <invented>" each time. The platform's
    // proxy appends the real address, and that is the one counted.
    for (let i = 0; i < 3; i++) {
      expect(await status({ token: WRONG, forwardedFor: `192.0.2.${i + 1}, ${A}` })).toBe(401);
    }
    expect(await status({ token: WRONG, forwardedFor: `192.0.2.99, ${A}` })).toBe(429);
    expect(await status({ forwardedFor: A })).toBe(429);
    // Someone really at one of the invented addresses is not limited.
    expect(await status({ forwardedFor: "192.0.2.1" })).toBe(200);
  });

  it("the platform's own addresses in the chain are skipped (one Cloudflare hop, private hops)", async () => {
    await start(options);
    const chain = `${A}, 172.64.0.1, 10.0.0.9`;
    for (let i = 0; i < 3; i++) expect(await status({ token: WRONG, forwardedFor: chain })).toBe(401);
    expect(await status({ forwardedFor: chain })).toBe(429);
    expect(await status({ forwardedFor: A })).toBe(429);
    expect(await status({ forwardedFor: `${B}, 172.64.0.1, 10.0.0.9` })).toBe(200);
  });
});

describe("without TRUST_PROXY the header is ignored", () => {
  it("every request counts against the address of the connection, whatever X-Forwarded-For says", async () => {
    await start({ adminFailedAuthLimit: { max: 3, windowMs: 15 * MINUTE } });
    for (let i = 0; i < 3; i++) {
      expect(await status({ token: WRONG, forwardedFor: `203.0.113.${i + 1}` })).toBe(401);
    }
    expect(await status({ token: WRONG, forwardedFor: "203.0.113.200" })).toBe(429);
    expect(await status()).toBe(429);
  });
});
