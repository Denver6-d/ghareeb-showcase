import { existsSync, readdirSync, readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createAccount, InMemoryAccountStore, type AccountStore } from "./accounts.js";
import { buildApp } from "./app.js";
import type { BlockStore } from "./blocks.js";
import { passThroughFilter } from "./chat.js";
import { loadConfig } from "./config.js";
import type { DatabaseCheck } from "./db/check.js";
import { MIGRATIONS_FOLDER } from "./db/client.js";
import { prepareStorage, type OpenedStorage } from "./db/storage.js";
import type { ReportStore } from "./reports.js";

// What the hosted server (Render + Neon) relies on: the migrations at startup, a health check
// that never touches the database, a sign-in that survives a slow database, and deploy files
// that agree with each other.

/** The server/ folder. */
const SERVER = new URL("../", import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, SERVER), "utf8").replaceAll("\r\n", "\n");

describe("prepareStorage: the database before the server listens", () => {
  const fake = (options: { migrate?: () => Promise<void>; check?: DatabaseCheck; kind?: "postgres" | "memory" } = {}) => {
    const calls: string[] = [];
    const storage: OpenedStorage = {
      kind: options.kind ?? "postgres",
      stores: {},
      migrate: async () => {
        calls.push("migrate");
        await options.migrate?.();
      },
      check: async () => {
        calls.push("check");
        return options.check ?? { ok: true };
      },
      close: async () => {},
    };
    return { storage, calls };
  };

  it("in production: applies the migrations, then runs the startup check", async () => {
    const { storage, calls } = fake();
    expect(await prepareStorage(storage, { production: true })).toEqual({ ok: true });
    expect(calls).toEqual(["migrate", "check"]);
  });

  it("in development: only the check; migrations are run by hand (npm run db:migrate)", async () => {
    const { storage, calls } = fake();
    expect(await prepareStorage(storage, { production: false })).toEqual({ ok: true });
    expect(calls).toEqual(["check"]);
  });

  it("a failed migration stops the start, with the code only, and the check does not run", async () => {
    const { storage, calls } = fake({
      migrate: async () => {
        throw Object.assign(new Error('permission denied for schema public, password "hunter2"'), { code: "42501" });
      },
    });
    const result = await prepareStorage(storage, { production: true });
    expect(result).toEqual({ ok: false, stage: "migrate", code: "42501" });
    expect(JSON.stringify(result)).not.toContain("hunter2");
    expect(calls).toEqual(["migrate"]);
  });

  it("a failed check after the migrations stops the start", async () => {
    const check = { ok: false, problem: "no_permission", code: "42501" } as const;
    const { storage } = fake({ check });
    expect(await prepareStorage(storage, { production: true })).toEqual({ ok: false, stage: "check", check });
  });

  it("in memory there is nothing to prepare", async () => {
    const { storage, calls } = fake({ kind: "memory" });
    expect(await prepareStorage(storage, { production: false })).toEqual({ ok: true });
    expect(calls).toEqual([]);
  });
});

describe("/healthz", () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("answers GET and HEAD without touching any store (it must not wake the database)", async () => {
    const touched: string[] = [];
    const untouchable = <T extends object>(name: string): T =>
      new Proxy({} as T, {
        get: (_target, property) => {
          touched.push(`${name}.${String(property)}`);
          throw new Error("a store was used");
        },
      });
    app = await buildApp({
      accounts: untouchable<AccountStore>("accounts"),
      blocks: untouchable<BlockStore>("blocks"),
      reports: untouchable<ReportStore>("reports"),
      filter: passThroughFilter,
      trustProxy: true,
    });

    const started = Date.now();
    for (let i = 0; i < 20; i++) {
      const get = await app.inject({ method: "GET", url: "/healthz", remoteAddress: "10.0.0.1" });
      expect(get.statusCode).toBe(200);
      expect(get.json()).toEqual({ ok: true });
    }
    // Uptime monitors often send HEAD.
    const head = await app.inject({ method: "HEAD", url: "/healthz" });
    expect(head.statusCode).toBe(200);
    expect(head.body).toBe("");

    expect(touched).toEqual([]);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("sign-in while the database is slow (it was asleep)", () => {
  let app: FastifyInstance | undefined;
  let socket: WebSocket | undefined;
  afterEach(async () => {
    socket?.terminate();
    await app?.close();
    app = undefined;
  });

  it("is not ended as auth_timeout: the wait is for the auth message, not for the database", async () => {
    const inner = new InMemoryAccountStore();
    const { token } = await createAccount(inner);
    // Every store call takes three times as long as the auth timeout.
    const slow = new Proxy(inner, {
      get: (target, property, receiver) => {
        const value = Reflect.get(target, property, receiver) as unknown;
        if (typeof value !== "function") return value;
        return async (...args: unknown[]) => {
          await new Promise((resolve) => setTimeout(resolve, 150));
          return (value as (...a: unknown[]) => unknown).apply(target, args);
        };
      },
    });
    app = await buildApp({ accounts: slow, filter: passThroughFilter, authTimeoutMs: 50 });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = app.server.address() as AddressInfo;

    const ws = new WebSocket(`ws://127.0.0.1:${port}/v1/ws`);
    socket = ws;
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    const first = new Promise<unknown>((resolve) => {
      ws.on("message", (data) => {
        const message = JSON.parse(data.toString()) as { type: string };
        if (message.type !== "presence") resolve(message);
      });
      ws.once("close", (code) => resolve({ closed: code }));
    });
    ws.send(JSON.stringify({ type: "auth", token }));
    expect(await first).toEqual({ type: "auth_ok", accountId: expect.any(String) });
  });

  it("a socket that never sends its auth message is still closed in time", async () => {
    app = await buildApp({ filter: passThroughFilter, authTimeoutMs: 50 });
    await app.listen({ port: 0, host: "127.0.0.1" });
    const { port } = app.server.address() as AddressInfo;
    const ws = new WebSocket(`ws://127.0.0.1:${port}/v1/ws`);
    socket = ws;
    const closed = await new Promise<number>((resolve) => ws.once("close", (code) => resolve(code)));
    expect(closed).toBe(4001);
  });
});

describe("the deploy files agree with each other", () => {
  const packageJson = JSON.parse(read("package.json")) as {
    engines: { node: string };
    scripts: Record<string, string>;
    dependencies: Record<string, string>;
  };
  const nodeVersion = read(".node-version").trim();
  const blueprint = read("../render.yaml");
  /** The value of one environment variable in render.yaml, or "sync: false". */
  const blueprintEnv = (key: string): string | undefined =>
    new RegExp(`- key: ${key}\\n\\s+(?:value: "?([^"\\n]*)"?|(sync: false))`).exec(blueprint)?.slice(1).find(Boolean);

  it("one Node version everywhere: .node-version, engines and render.yaml", () => {
    expect(nodeVersion).toMatch(/^\d+\.\d+\.\d+$/);
    const major = nodeVersion.split(".")[0];
    expect(packageJson.engines.node).toBe(`${major}.x`);
    expect(blueprintEnv("NODE_VERSION")).toBe(nodeVersion);
  });

  it("start runs the compiled JavaScript with plain node, and the build makes it", () => {
    expect(packageJson.scripts["start"]).toBe("node dist/index.js");
    expect(packageJson.scripts["build"]).toContain("tsc -p tsconfig.build.json");
    expect(blueprint).toContain("startCommand: node dist/index.js");
    expect(blueprint).toMatch(/buildCommand: npm ci --include=dev && npm run build/);
    // Nothing the running server needs is a development dependency.
    expect(Object.keys(packageJson.dependencies)).toEqual(
      expect.arrayContaining(["fastify", "@fastify/websocket", "drizzle-orm", "pg", "zod"]),
    );
    expect(Object.keys(packageJson.dependencies)).not.toContain("tsx");
  });

  it("render.yaml: free plan, Frankfurt, the server folder, the health check, the settings", () => {
    for (const line of [
      "type: web",
      "runtime: node",
      "plan: free",
      "region: frankfurt",
      "rootDir: server",
      "healthCheckPath: /healthz",
    ]) {
      expect(blueprint).toContain(line);
    }
    expect(blueprintEnv("NODE_ENV")).toBe("production");
    expect(blueprintEnv("TRUST_PROXY")).toBe("true");
    expect(blueprintEnv("MODERATION_TIMEOUT_MS")).toBe("3000");
  });

  it("render.yaml holds no secret: the three secrets are asked for in the dashboard", () => {
    for (const secret of ["OPENAI_API_KEY", "DATABASE_URL", "ADMIN_TOKEN"]) {
      expect(blueprintEnv(secret), secret).toBe("sync: false");
    }
    expect(blueprint).not.toMatch(/postgres(ql)?:\/\//);
    expect(blueprint).not.toMatch(/sk-[A-Za-z0-9]/);
  });

  it("the server listens on PORT and on every interface, as the host requires", () => {
    expect(loadConfig({ PORT: "10000" })).toMatchObject({ port: 10000, host: "0.0.0.0" });
  });

  it("the compiled server finds the same migrations folder as the source", () => {
    // src/db/client.ts and dist/db/client.js are both two levels below server/.
    const fromDist = fileURLToPath(new URL("../../drizzle", new URL("dist/db/client.js", SERVER)));
    expect(fromDist).toBe(MIGRATIONS_FOLDER);
    expect(existsSync(`${MIGRATIONS_FOLDER}/meta/_journal.json`)).toBe(true);
    expect(readdirSync(MIGRATIONS_FOLDER).some((name) => name.endsWith(".sql"))).toBe(true);
  });

  it(".env.example documents TRUST_PROXY and holds no value for a secret", () => {
    const example = read(".env.example");
    expect(example).toMatch(/^TRUST_PROXY=false$/m);
    for (const secret of ["OPENAI_API_KEY", "DATABASE_URL", "ADMIN_TOKEN"]) {
      expect(example).toMatch(new RegExp(`^${secret}=$`, "m"));
    }
  });
});
