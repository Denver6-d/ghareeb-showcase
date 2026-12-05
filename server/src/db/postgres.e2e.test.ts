import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { buildApp } from "../app.js";
import { passThroughFilter } from "../chat.js";
import { PgAccountStore } from "./account-store.js";
import { PgBlockStore } from "./block-store.js";
import { PgReportStore } from "./report-store.js";
import { closeServer, type Storage } from "./storage.js";
import { createTestDatabase, TEST_DATABASE_TIMEOUT_MS, type TestDatabase } from "./testing.js";

// The whole server on PostgreSQL (PGlite, in memory): accounts, blocks and reports all go
// through the PostgreSQL stores, over real WebSockets. A "restart" builds a new server with new
// store objects on the same database, as a real restart would.

let database: TestDatabase;
let app: FastifyInstance | undefined;
let httpUrl: string;
let wsUrl: string;
let sockets: WebSocket[] = [];

beforeAll(async () => {
  database = await createTestDatabase();
}, TEST_DATABASE_TIMEOUT_MS);
afterAll(async () => {
  await database.close();
});
beforeEach(async () => {
  await database.reset();
  await startServer();
});
afterEach(async () => {
  await stopServer();
});

async function startServer(): Promise<void> {
  app = await buildApp({
    accounts: new PgAccountStore(database.db),
    blocks: new PgBlockStore(database.db),
    reports: new PgReportStore(database.db),
    filter: passThroughFilter,
  });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const { port } = app.server.address() as AddressInfo;
  httpUrl = `http://127.0.0.1:${port}`;
  wsUrl = `ws://127.0.0.1:${port}/v1/ws`;
}

async function stopServer(): Promise<void> {
  for (const socket of sockets) socket.terminate();
  sockets = [];
  await app?.close();
  app = undefined;
}

/** Everything in memory is gone; the database stays. */
async function restart(): Promise<void> {
  await stopServer();
  await startServer();
}

const rows = async <T>(sql: string, params: unknown[] = []): Promise<T[]> =>
  (await database.client.query<T>(sql, params)).rows;

class Client {
  readonly ws: WebSocket;
  private readonly inbox: any[] = [];
  private readonly waiters: ((message: any) => void)[] = [];

  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on("message", (data) => {
      const message = JSON.parse(data.toString());
      if (message.type === "presence") return;
      const waiter = this.waiters.shift();
      if (waiter) waiter(message);
      else this.inbox.push(message);
    });
  }

  send(message: unknown): void {
    this.ws.send(JSON.stringify(message));
  }

  next(): Promise<any> {
    const queued = this.inbox.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out waiting for a message")), 3000);
      this.waiters.push((message) => {
        clearTimeout(timer);
        resolve(message);
      });
    });
  }

  /** Waits a little and checks that nothing arrived. */
  async expectQuiet(ms = 150): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
    expect(this.inbox).toEqual([]);
  }
}

interface Account {
  accountId: string;
  token: string;
}

async function newAccount(): Promise<Account> {
  const response = await fetch(`${httpUrl}/v1/accounts`, { method: "POST" });
  expect(response.status).toBe(201);
  return (await response.json()) as Account;
}

/** Signs in and returns the client and its auth_ok message. */
async function signIn(account: Account): Promise<{ client: Client; authOk: any }> {
  const ws = new WebSocket(wsUrl);
  sockets.push(ws);
  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });
  const client = new Client(ws);
  client.send({ type: "auth", token: account.token });
  return { client, authOk: await client.next() };
}

async function connect(account: Account): Promise<Client> {
  const { client, authOk } = await signIn(account);
  expect(authOk).toEqual({ type: "auth_ok", accountId: expect.any(String) });
  return client;
}

const joinBoredom = (client: Client, gender: string): void =>
  client.send({ type: "join_queue", kind: "boredom", gender, sameGenderOnly: false });

/** Puts both in the queue; returns the chat id if they were matched, or null. */
async function tryToMatch(a: Client, b: Client): Promise<string | null> {
  joinBoredom(a, "male");
  expect(await a.next()).toEqual({ type: "queued" });
  joinBoredom(b, "female");
  const first = await b.next();
  if (first.type === "queued") return null;
  expect(first.type).toBe("matched");
  expect((await a.next()).type).toBe("matched");
  return first.chatId as string;
}

describe("a blocked pair is never matched again, through PostgreSQL", () => {
  it("not by this server, and not after a restart", async () => {
    const ali = await newAccount();
    const sara = await newAccount();
    const omar = await newAccount();

    let a = await connect(ali);
    let b = await connect(sara);
    const chatId = await tryToMatch(a, b);
    expect(chatId).not.toBeNull();

    b.send({ type: "block_partner", chatId });
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "you_ended" });
    expect(await b.next()).toEqual({ type: "blocked", chatId });
    expect(await a.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });
    expect(await rows("SELECT blocker_id, blocked_id FROM blocks")).toEqual([
      { blocker_id: sara.accountId, blocked_id: ali.accountId },
    ]);

    // Both wait in the same queue: they are not matched.
    expect(await tryToMatch(a, b)).toBeNull();
    await a.expectQuiet();

    // The server restarts. Every queue, chat and in-memory copy is gone; the block is not.
    await restart();
    a = await connect(ali);
    b = await connect(sara);
    expect(await tryToMatch(a, b)).toBeNull();
    await a.expectQuiet();

    // Matching itself still works: a third person is matched with the one waiting first.
    const c = await connect(omar);
    joinBoredom(c, "male");
    const matchedC = await c.next();
    expect(matchedC.type).toBe("matched");
    expect((await a.next()).type).toBe("matched");
  });
});

describe("a blocked pair is never matched again, whoever signs in first after a restart", () => {
  it.each([
    ["the blocker", true],
    ["the blocked one", false],
  ])("%s signs in first", async (_who, blockerFirst) => {
    const ali = await newAccount();
    const sara = await newAccount();
    let a = await connect(ali);
    let b = await connect(sara);
    const chatId = await tryToMatch(a, b);
    b.send({ type: "block_partner", chatId });
    expect((await b.next()).type).toBe("chat_ended");
    expect(await b.next()).toEqual({ type: "blocked", chatId });
    expect((await a.next()).type).toBe("chat_ended");

    await restart();
    // Sara blocked Ali. The first to sign in waits in the queue; the second must not be matched.
    if (blockerFirst) {
      b = await connect(sara);
      a = await connect(ali);
      expect(await tryToMatch(b, a)).toBeNull();
    } else {
      a = await connect(ali);
      b = await connect(sara);
      expect(await tryToMatch(a, b)).toBeNull();
    }
    await a.expectQuiet();
    await b.expectQuiet();
  });
});

describe("shutdown", () => {
  it("closes every WebSocket first, and only then the database pool", async () => {
    const client = await connect(await newAccount());
    const closed = new Promise<number>((resolve) => client.ws.once("close", (code) => resolve(code)));
    const order: string[] = [];
    client.ws.once("close", () => order.push("socket closed"));
    const storage: Storage = {
      kind: "postgres",
      stores: {},
      check: async () => ({ ok: true }),
      close: async () => {
        // The pool closes after the server, so the socket must be closed by now.
        await closed;
        order.push("pool closed");
      },
    };
    await closeServer(app!, storage);
    app = undefined;
    expect(order).toEqual(["socket closed", "pool closed"]);
    // The app reconnects after any close that is not auth_failed, and keeps its token.
    expect(await closed).not.toBe(4001);
  });
});

describe("the hourly retention job, on PostgreSQL", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("deletes the text of reports older than 90 days and keeps the report rows", async () => {
    await stopServer();
    const now = Date.parse("2026-11-28T03:00:00Z");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"], now });
    await startServer();

    const reports = new PgReportStore(database.db);
    const [reporter, reported] = [await newAccount(), await newAccount()];
    const report = (createdAt: string, chatId: string) =>
      reports.add({
        reportedAccountId: reported.accountId,
        reporterAccountId: reporter.accountId,
        chatId,
        reason: "harassment",
        messages: [{ messageId: crypto.randomUUID(), from: "reported", text: "نص مبلّغ عنه" }],
        unverifiedCount: 0,
        hasEvidence: true,
        priority: false,
        createdAt: Date.parse(createdAt),
      });
    // 91 days old, exactly 90 days old, and 10 days old.
    const old = await report("2026-08-29T03:00:00Z", crypto.randomUUID());
    const boundary = await report("2026-08-30T03:00:00Z", crypto.randomUUID());
    const recent = await report("2026-11-18T03:00:00Z", crypto.randomUUID());
    const withText = async () =>
      (await rows<{ report_id: string }>("SELECT DISTINCT report_id FROM report_messages ORDER BY report_id")).map(
        (row) => row.report_id,
      );

    // Nothing runs before the hour is up.
    await vi.advanceTimersByTimeAsync(59 * 60 * 1000);
    expect((await withText()).length).toBe(3);

    // The hourly run (at 04:00): the 91-day-old text goes. At 04:00 the boundary report is
    // 90 days and one hour old, so it goes too; the recent one stays.
    await vi.advanceTimersByTimeAsync(60 * 1000);
    await vi.waitFor(async () => expect(await withText()).toEqual([recent.id]));
    expect(await rows("SELECT count(*)::int AS count FROM reports")).toEqual([{ count: 3 }]);
    expect(
      await rows<{ id: string; deleted: string | null }>(
        "SELECT id, text_deleted_at::text AS deleted FROM reports ORDER BY created_at",
      ),
    ).toEqual([
      { id: old.id, deleted: "2026-11-28 04:00:00+00" },
      { id: boundary.id, deleted: "2026-11-28 04:00:00+00" },
      { id: recent.id, deleted: null },
    ]);
  });
});

describe("automatic suspension, through PostgreSQL", () => {
  it("3 different reporters with evidence suspend the account, and it stays suspended after a restart", async () => {
    const x = await newAccount();
    const xc = await connect(x);

    for (let i = 1; i <= 3; i++) {
      const reporter = await connect(await newAccount());
      const chatId = await tryToMatch(xc, reporter);
      expect(chatId).not.toBeNull();

      xc.send({ type: "send_message", chatId, clientMessageId: `x-${i}`, text: "كلام سيء" });
      const evidence = await reporter.next();
      expect(evidence.type).toBe("message");
      expect((await xc.next()).type).toBe("message_ack");

      reporter.send({
        type: "report",
        chatId,
        reason: "harassment",
        messages: [{ messageId: evidence.messageId, text: evidence.text }],
      });
      expect((await reporter.next()).reason).toBe("you_ended");
      expect(await reporter.next()).toEqual({ type: "report_received", chatId });
      expect(await xc.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });

      const [account] = await rows<{ suspended: boolean }>("SELECT suspended FROM accounts WHERE id = $1", [
        x.accountId,
      ]);
      expect(account?.suspended, `after report ${i}`).toBe(i === 3);
    }

    // In the database: three reports with evidence, their text, and the suspension date.
    expect(
      await rows("SELECT count(*)::int AS reports, bool_and(has_evidence) AS evidence FROM reports"),
    ).toEqual([{ reports: 3, evidence: true }]);
    expect(await rows("SELECT count(*)::int AS count FROM report_messages")).toEqual([{ count: 3 }]);
    expect(
      await rows("SELECT suspended_at IS NOT NULL AS dated FROM accounts WHERE id = $1", [x.accountId]),
    ).toEqual([{ dated: true }]);

    // The suspended account cannot join the queue.
    joinBoredom(xc, "male");
    expect(await xc.next()).toEqual({ type: "error", code: "account_suspended" });

    // After a restart, it signs in suspended, and still cannot join.
    await restart();
    const { client: again, authOk } = await signIn(x);
    expect(authOk).toEqual({ type: "auth_ok", accountId: expect.any(String), suspended: true });
    joinBoredom(again, "male");
    expect(await again.next()).toEqual({ type: "error", code: "account_suspended" });
  });
});
