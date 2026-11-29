import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import { addressKind, clientAddress, describeChain, loadTrustProxy } from "./proxy.js";

// The client address behind a proxy, and the account-creation limit in both modes:
// TRUST_PROXY=true (Render) and the default (the server reached directly).

const CLIENT = "203.0.113.7"; // a public address
const OTHER_CLIENT = "198.51.100.23";
const CLOUDFLARE_EDGE = "162.158.90.11";
const INTERNAL = "10.201.4.9"; // the platform's load balancer

describe("addressKind", () => {
  it.each([
    ["127.0.0.1", "private"],
    ["10.1.2.3", "private"],
    ["172.16.0.1", "private"],
    ["172.31.255.255", "private"],
    ["192.168.0.104", "private"],
    ["100.64.0.1", "private"],
    ["169.254.1.1", "private"],
    ["::1", "private"],
    ["fd12:3456::1", "private"],
    ["fe80::1", "private"],
    ["::ffff:10.1.2.3", "private"],
    ["162.158.90.11", "cloudflare"],
    ["104.16.0.1", "cloudflare"],
    ["172.64.0.1", "cloudflare"],
    ["2606:4700::1111", "cloudflare"],
    ["::ffff:162.158.90.11", "cloudflare"],
    ["203.0.113.7", "public"],
    ["172.32.0.1", "public"],
    ["8.8.8.8", "public"],
    ["2001:db8::1", "public"],
    ["", "invalid"],
    ["unknown", "invalid"],
    ["1.2.3.4:5678", "invalid"],
    ["<script>", "invalid"],
  ] as const)("%s is %s", (address, kind) => {
    expect(addressKind(address)).toBe(kind);
  });
});

describe("clientAddress with TRUST_PROXY=true", () => {
  const behindProxy = (forwardedFor: string | string[] | undefined) => clientAddress(INTERNAL, forwardedFor, true);

  it("takes the address the proxy added: the one before the proxies' own", () => {
    expect(behindProxy(`${CLIENT}, ${CLOUDFLARE_EDGE}, 10.3.3.3`)).toBe(CLIENT);
    expect(behindProxy(`${CLIENT}, ${CLOUDFLARE_EDGE}`)).toBe(CLIENT);
    expect(behindProxy(CLIENT)).toBe(CLIENT);
    expect(behindProxy(`2001:db8::7, 2606:4700::1`)).toBe("2001:db8::7");
  });

  it("ignores what the client itself put at the left of the header", () => {
    // The client sent "X-Forwarded-For: 1.2.3.4"; the proxies appended the truth.
    expect(behindProxy(`1.2.3.4, ${CLIENT}, ${CLOUDFLARE_EDGE}`)).toBe(CLIENT);
    expect(behindProxy(`1.2.3.4, 5.6.7.8, ${CLIENT}`)).toBe(CLIENT);
    // Pretending to be a proxy does not help either: the forged entries are left of the client.
    expect(behindProxy(`1.2.3.4, 10.0.0.1, ${CLOUDFLARE_EDGE}, ${CLIENT}, ${CLOUDFLARE_EDGE}`)).toBe(CLIENT);
  });

  it("a different forged header never changes the address: the limit cannot be skipped", () => {
    const seen = new Set(
      ["9.9.9.9", "8.8.8.8, 7.7.7.7", "10.0.0.1", "garbage"].map((forged) =>
        behindProxy(`${forged}, ${CLIENT}, ${CLOUDFLARE_EDGE}`),
      ),
    );
    expect([...seen]).toEqual([CLIENT]);
  });

  it("a client that itself comes from a Cloudflare address is still the client", () => {
    // Only ONE Cloudflare address is skipped as a proxy.
    const warp = "104.26.1.1";
    expect(behindProxy(`1.2.3.4, ${warp}, ${CLOUDFLARE_EDGE}`)).toBe(warp);
  });

  it("reads several header lines as one list", () => {
    expect(behindProxy([`1.2.3.4, ${CLIENT}`, CLOUDFLARE_EDGE])).toBe(CLIENT);
  });

  it("an entry that is not an address stops the reading: the nearest proxy counts", () => {
    expect(behindProxy(`${CLIENT}, not-an-address, ${CLOUDFLARE_EDGE}`)).toBe(CLOUDFLARE_EDGE);
    expect(behindProxy("not-an-address")).toBe(INTERNAL);
  });

  it("without a header, or with proxies only, the nearest known address counts", () => {
    expect(behindProxy(undefined)).toBe(INTERNAL);
    expect(behindProxy("")).toBe(INTERNAL);
    expect(behindProxy("10.9.9.9")).toBe("10.9.9.9");
  });

  it("ignores the header when the connection does not come from the platform's network", () => {
    // TRUST_PROXY=true by mistake on a server that is reached directly.
    expect(clientAddress(OTHER_CLIENT, CLIENT, true)).toBe(OTHER_CLIENT);
    expect(clientAddress(CLOUDFLARE_EDGE, CLIENT, true)).toBe(CLOUDFLARE_EDGE);
  });

  it("an IPv4 connection reported in IPv6 form is the same address", () => {
    expect(clientAddress("::ffff:10.201.4.9", `::ffff:203.0.113.7`, true)).toBe(CLIENT);
  });
});

describe("clientAddress without TRUST_PROXY (the default)", () => {
  it("is always the address of the connection, whatever the header says", () => {
    expect(clientAddress("127.0.0.1", CLIENT, false)).toBe("127.0.0.1");
    expect(clientAddress(OTHER_CLIENT, `${CLIENT}, ${CLOUDFLARE_EDGE}`, false)).toBe(OTHER_CLIENT);
    expect(clientAddress("::ffff:192.168.0.50", undefined, false)).toBe("192.168.0.50");
    expect(clientAddress(undefined, CLIENT, false)).toBe("");
  });
});

describe("describeChain", () => {
  it("gives kinds of address and no address", () => {
    const chain = describeChain(INTERNAL, `1.2.3.4, ${CLIENT}, ${CLOUDFLARE_EDGE}`, true);
    expect(chain).toEqual({ peer: "private", forwarded: ["public", "public", "cloudflare"], client: "public" });
    expect(JSON.stringify(chain)).not.toMatch(/\d+\.\d+/);
  });
});

describe("loadTrustProxy", () => {
  it("is off unless TRUST_PROXY is exactly true", () => {
    expect(loadTrustProxy({})).toBe(false);
    expect(loadTrustProxy({ TRUST_PROXY: "" })).toBe(false);
    expect(loadTrustProxy({ TRUST_PROXY: "false" })).toBe(false);
    expect(loadTrustProxy({ TRUST_PROXY: "true" })).toBe(true);
    expect(loadTrustProxy({ TRUST_PROXY: " TRUE " })).toBe(true);
  });

  it("refuses any other value instead of guessing", () => {
    expect(() => loadTrustProxy({ TRUST_PROXY: "1" })).toThrow("TRUST_PROXY");
    expect(() => loadTrustProxy({ TRUST_PROXY: "yes" })).toThrow("TRUST_PROXY");
  });
});

describe("the account-creation limit, per client address", () => {
  let app: FastifyInstance | undefined;
  const logged: string[] = [];

  afterEach(async () => {
    await app?.close();
    app = undefined;
    logged.length = 0;
  });

  const start = async (trustProxy: boolean | undefined): Promise<void> => {
    app = await buildApp({
      accountCreationLimit: { max: 2, windowMs: 60_000 },
      logStream: { write: (line) => logged.push(line) },
      ...(trustProxy === undefined ? {} : { trustProxy }),
    });
  };

  /** One POST /v1/accounts as the server would receive it; returns the status. */
  const create = async (remoteAddress: string, forwardedFor?: string): Promise<number> => {
    const response = await app!.inject({
      method: "POST",
      url: "/v1/accounts",
      remoteAddress,
      headers: forwardedFor === undefined ? {} : { "x-forwarded-for": forwardedFor },
    });
    return response.statusCode;
  };

  it("TRUST_PROXY=true: every client has its own limit, although all come through one proxy", async () => {
    await start(true);
    const fromClient = (client: string) => create(INTERNAL, `${client}, ${CLOUDFLARE_EDGE}`);
    expect(await fromClient(CLIENT)).toBe(201);
    expect(await fromClient(CLIENT)).toBe(201);
    expect(await fromClient(CLIENT)).toBe(429);
    // Another client, same proxy: not limited by the first one.
    expect(await fromClient(OTHER_CLIENT)).toBe(201);
    expect(await fromClient(OTHER_CLIENT)).toBe(201);
    expect(await fromClient(OTHER_CLIENT)).toBe(429);
  });

  it("TRUST_PROXY=true: a forged header does not give a new limit", async () => {
    await start(true);
    const forged = (fake: string) => create(INTERNAL, `${fake}, ${CLIENT}, ${CLOUDFLARE_EDGE}`);
    expect(await forged("1.1.1.1")).toBe(201);
    expect(await forged("2.2.2.2")).toBe(201);
    expect(await forged("3.3.3.3")).toBe(429);
    expect(await forged("4.4.4.4, 5.5.5.5")).toBe(429);
  });

  it("TRUST_PROXY=true: the header is ignored when the connection is not from the platform", async () => {
    await start(true);
    // Reached directly from the internet: the header is the client's own claim.
    expect(await create(OTHER_CLIENT, "1.1.1.1")).toBe(201);
    expect(await create(OTHER_CLIENT, "2.2.2.2")).toBe(201);
    expect(await create(OTHER_CLIENT, "3.3.3.3")).toBe(429);
  });

  it("TRUST_PROXY=true: logs the shape of the proxy chain once, without any address", async () => {
    await start(true);
    await create(INTERNAL, `1.2.3.4, ${CLIENT}, ${CLOUDFLARE_EDGE}`);
    await create(INTERNAL, `${OTHER_CLIENT}, ${CLOUDFLARE_EDGE}`);
    const chains = logged.map((line) => JSON.parse(line)).filter((entry) => entry.event === "proxy_chain");
    expect(chains).toHaveLength(1);
    expect(chains[0]).toMatchObject({
      peer: "private",
      forwarded: ["public", "public", "cloudflare"],
      client: "public",
    });
    const everything = logged.join("\n");
    for (const address of [CLIENT, OTHER_CLIENT, CLOUDFLARE_EDGE, INTERNAL, "1.2.3.4"]) {
      expect(everything).not.toContain(address);
    }
  });

  it.each([
    ["TRUST_PROXY=false", false],
    ["TRUST_PROXY not set", undefined],
  ])("%s: the header is ignored, the connection's address counts", async (_name, trustProxy) => {
    await start(trustProxy);
    // The same connection address with a different header every time: one limit.
    expect(await create("192.168.0.50", "1.1.1.1")).toBe(201);
    expect(await create("192.168.0.50", "2.2.2.2")).toBe(201);
    expect(await create("192.168.0.50", "3.3.3.3")).toBe(429);
    expect(await create("192.168.0.50")).toBe(429);
    // A different connection address has its own limit, also with the same header.
    expect(await create("192.168.0.51", "1.1.1.1")).toBe(201);
    // Nothing about a proxy is logged.
    expect(logged.join("\n")).not.toContain("proxy_chain");
  });
});
