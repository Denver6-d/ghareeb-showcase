import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import {
  createAccount as createStoredAccount,
  hashToken,
  InMemoryAccountStore,
  utcDay,
  type Account,
  type AccountStore,
} from "./accounts.js";
import { buildApp } from "./app.js";
import { InMemoryBlockStore, type BlockStore } from "./blocks.js";
import { passThroughFilter } from "./chat.js";
import { StoreUnavailableError } from "./db/errors.js";
import {
  InMemoryReportStore,
  type NewReport,
  type Report,
  type ReportStatus,
  type ReportStore,
} from "./reports.js";

// What the server does when a store (the database) cannot be reached: at every place that uses
// it, the socket is closed (or the HTTP answer is 503), and the log carries the error code only.
// The stores here are the in-memory ones with a switch that makes chosen methods fail.

type Method = keyof AccountStore;

/** Something a real database error could carry: none of it may reach a log or a client. */
const LEAK = "hunter2-Key-(token_hash)=(deadbeef)";

class FlakyAccountStore implements AccountStore {
  readonly inner = new InMemoryAccountStore();
  /** The methods that fail right now. */
  readonly failing = new Set<Method>();
  /** What a failing method throws. By default, what PgAccountStore throws. */
  error: () => unknown = () => new StoreUnavailableError("57P01");
  readonly calls: Method[] = [];

  private use(method: Method): void {
    this.calls.push(method);
    if (this.failing.has(method)) throw this.error();
  }

  async insert(account: Account): Promise<void> {
    this.use("insert");
    return this.inner.insert(account);
  }
  async findByTokenHash(tokenHash: string): Promise<Account | undefined> {
    this.use("findByTokenHash");
    return this.inner.findByTokenHash(tokenHash);
  }
  async incrementThanks(accountId: string): Promise<number | undefined> {
    this.use("incrementThanks");
    return this.inner.incrementThanks(accountId);
  }
  async findById(accountId: string): Promise<Account | undefined> {
    this.use("findById");
    return this.inner.findById(accountId);
  }
  async setSuspended(accountId: string, suspended: boolean): Promise<boolean> {
    this.use("setSuspended");
    return this.inner.setSuspended(accountId, suspended);
  }
  async markSeen(accountId: string, day: string): Promise<void> {
    this.use("markSeen");
    return this.inner.markSeen(accountId, day);
  }
  async delete(accountId: string): Promise<boolean> {
    this.use("delete");
    return this.inner.delete(accountId);
  }
  async listInactive(beforeDay: string, limit: number): Promise<string[]> {
    this.use("listInactive");
    return this.inner.listInactive(beforeDay, limit);
  }
}

/** Fails like PgBlockStore: a block that cannot be saved still holds in memory. */
class FlakyBlockStore implements BlockStore {
  readonly inner = new InMemoryBlockStore();
  readonly failing = new Set<"load" | "block" | "forgetAccount">();

  async load(_accountId: string): Promise<void> {
    if (this.failing.has("load")) throw new StoreUnavailableError("57P01");
    return this.inner.load();
  }
  async block(blocker: string, blocked: string): Promise<void> {
    this.inner.remember(blocker, blocked);
    if (this.failing.has("block")) throw new StoreUnavailableError("57P01");
  }
  isBlocked(a: string, b: string): boolean {
    return this.inner.isBlocked(a, b);
  }
  async forgetAccount(accountId: string): Promise<void> {
    this.inner.forget(accountId);
    if (this.failing.has("forgetAccount")) throw new StoreUnavailableError("57P01");
  }
}

type ReportMethod = keyof ReportStore;

/** The in-memory report store with a switch that makes chosen methods fail. */
class FlakyReportStore implements ReportStore {
  readonly inner = new InMemoryReportStore();
  readonly failing = new Set<ReportMethod>();

  private check(method: ReportMethod): void {
    if (this.failing.has(method)) throw new StoreUnavailableError("57P01");
  }
  async add(report: NewReport): Promise<Report> {
    this.check("add");
    return this.inner.add(report);
  }
  async get(id: string): Promise<Report | undefined> {
    this.check("get");
    return this.inner.get(id);
  }
  async list(status?: ReportStatus): Promise<Report[]> {
    this.check("list");
    return this.inner.list(status);
  }
  async setStatus(id: string, status: ReportStatus): Promise<Report | undefined> {
    this.check("setStatus");
    return this.inner.setStatus(id, status);
  }
  async hasReport(reporterAccountId: string, chatId: string): Promise<boolean> {
    this.check("hasReport");
    return this.inner.hasReport(reporterAccountId, chatId);
  }
  async countDistinctReportersWithEvidence(reportedAccountId: string, since: number): Promise<number> {
    this.check("countDistinctReportersWithEvidence");
    return this.inner.countDistinctReportersWithEvidence(reportedAccountId, since);
  }
  async countReportsByReporterAfter(reporterAccountId: string, after: number): Promise<number> {
    this.check("countReportsByReporterAfter");
    return this.inner.countReportsByReporterAfter(reporterAccountId, after);
  }
  async deleteTextBefore(cutoff: number, now: number): Promise<number> {
    this.check("deleteTextBefore");
    return this.inner.deleteTextBefore(cutoff, now);
  }
  async forgetAccount(accountId: string): Promise<void> {
    this.check("forgetAccount");
    return this.inner.forgetAccount(accountId);
  }
}

/** A WebSocket client that lets a test await server messages one by one (presence is skipped). */
class Client {
  readonly ws: WebSocket;
  readonly closed: Promise<number>;
  readonly received: any[] = [];
  private readonly inbox: any[] = [];
  private readonly waiters: ((message: any) => void)[] = [];

  constructor(ws: WebSocket) {
    this.ws = ws;
    this.closed = new Promise((resolve) => ws.once("close", (code) => resolve(code)));
    ws.on("message", (data) => {
      const message = JSON.parse(data.toString());
      if (message.type === "presence") return;
      this.received.push(message);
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
      const timer = setTimeout(() => reject(new Error("timed out waiting for a message")), 2000);
      this.waiters.push((message) => {
        clearTimeout(timer);
        resolve(message);
      });
    });
  }
}

const ADMIN_TOKEN = "admin-token-for-tests-0123456789";
const TRY_AGAIN_LATER = 1013;

let app: FastifyInstance;
let store: FlakyAccountStore;
let blocks: FlakyBlockStore;
let reports: FlakyReportStore;
let logLines: string[];
let httpUrl: string;
let wsUrl: string;
let sockets: WebSocket[];

beforeEach(async () => {
  store = new FlakyAccountStore();
  blocks = new FlakyBlockStore();
  reports = new FlakyReportStore();
  logLines = [];
  sockets = [];
  app = await buildApp({
    accounts: store,
    blocks,
    reports,
    filter: passThroughFilter,
    adminToken: ADMIN_TOKEN,
    logStream: { write: (line) => void logLines.push(line) },
  });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const { port } = app.server.address() as AddressInfo;
  httpUrl = `http://127.0.0.1:${port}`;
  wsUrl = `ws://127.0.0.1:${port}/v1/ws`;
});

afterEach(async () => {
  for (const socket of sockets) socket.terminate();
  await app.close();
});

const logs = (): Record<string, unknown>[] => logLines.map((line) => JSON.parse(line) as Record<string, unknown>);
const databaseErrors = (): Record<string, unknown>[] =>
  logs()
    .filter((entry) => entry["event"] === "database_error")
    .map(({ event, operation, code, ...rest }) => ({ event, operation, code, extraKeys: Object.keys(rest).sort() }));

/** The fields pino adds to every line. A database_error line has these and nothing more. */
const PINO_KEYS = ["hostname", "level", "pid", "time"];
const databaseError = (operation: string, code = "57P01") => ({
  event: "database_error",
  operation,
  code,
  extraKeys: PINO_KEYS,
});

async function open(): Promise<Client> {
  const ws = new WebSocket(wsUrl);
  sockets.push(ws);
  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });
  return new Client(ws);
}

async function signIn(token: string): Promise<Client> {
  const client = await open();
  client.send({ type: "auth", token });
  expect(await client.next()).toEqual({ type: "auth_ok", accountId: expect.any(String) });
  return client;
}

/** A (listener) and B (venter) in a venting chat. */
async function pair() {
  const accountA = await createStoredAccount(store.inner);
  const accountB = await createStoredAccount(store.inner);
  const a = await signIn(accountA.token);
  const b = await signIn(accountB.token);
  a.send({ type: "join_queue", kind: "venting", role: "listener", gender: "male", sameGenderOnly: false });
  expect(await a.next()).toEqual({ type: "queued" });
  b.send({ type: "join_queue", kind: "venting", role: "venter", gender: "female", sameGenderOnly: false });
  const matched = await a.next();
  expect((await b.next()).type).toBe("matched");
  return { a, b, accountA, accountB, chatId: matched.chatId as string };
}

const admin = (method: string, path: string, body?: unknown): Promise<Response> =>
  fetch(`${httpUrl}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${ADMIN_TOKEN}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

describe("creating an account while the database is down", () => {
  it("answers 503, logs the code only, and works again afterwards", async () => {
    store.failing.add("insert");
    const response = await fetch(`${httpUrl}/v1/accounts`, { method: "POST" });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
    expect(store.inner.snapshot()).toEqual([]);
    expect(databaseErrors()).toEqual([databaseError("create_account")]);

    store.failing.clear();
    expect((await fetch(`${httpUrl}/v1/accounts`, { method: "POST" })).status).toBe(201);
  });

  it("logs nothing of the error but its code, whatever the store throws", async () => {
    store.failing.add("insert");
    store.error = () => Object.assign(new Error(`duplicate key ${LEAK}`), { code: "08006", detail: LEAK });
    const response = await fetch(`${httpUrl}/v1/accounts`, { method: "POST" });
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain(LEAK);
    expect(databaseErrors()).toEqual([databaseError("create_account", "08006")]);
    expect(logLines.join("\n")).not.toContain(LEAK);
    expect(logLines.join("\n")).not.toContain("duplicate key");
  });
});

describe("signing in while the database is down", () => {
  it("closes the socket with 'try again later' and no message, so the app keeps its token", async () => {
    const account = await createStoredAccount(store.inner);
    store.failing.add("findByTokenHash");

    const client = await open();
    client.send({ type: "auth", token: account.token });
    expect(await client.closed).toBe(TRY_AGAIN_LATER);
    // No auth_failed: that would tell the app its token is wrong and make it create a new account.
    expect(client.received).toEqual([]);
    expect(databaseErrors()).toEqual([databaseError("auth")]);

    // The database is back: the same token signs in.
    store.failing.clear();
    await signIn(account.token);
  });

  it("the same when only the last-seen write fails", async () => {
    const account = await createStoredAccount(store.inner);
    store.failing.add("markSeen");
    const client = await open();
    client.send({ type: "auth", token: account.token });
    expect(await client.closed).toBe(TRY_AGAIN_LATER);
    expect(client.received).toEqual([]);
    expect(databaseErrors()).toEqual([databaseError("auth")]);
  });

  it("never logs the token, its hash, or anything from the error", async () => {
    const account = await createStoredAccount(store.inner);
    store.failing.add("findByTokenHash");
    store.error = () => Object.assign(new Error(`lost connection ${LEAK}`), { code: "ECONNRESET" });
    const client = await open();
    client.send({ type: "auth", token: account.token });
    expect(await client.closed).toBe(TRY_AGAIN_LATER);

    const all = logLines.join("\n");
    expect(databaseErrors()).toEqual([databaseError("auth", "ECONNRESET")]);
    expect(all).not.toContain(account.token);
    expect(all).not.toContain(hashToken(account.token));
    expect(all).not.toContain(LEAK);
    expect(all).not.toContain("lost connection");
  });

  it("a wrong token is still answered with auth_failed when the database works", async () => {
    const client = await open();
    client.send({ type: "auth", token: "not-a-real-token" });
    expect(await client.next()).toEqual({ type: "error", code: "auth_failed" });
    expect(await client.closed).toBe(4001);
    expect(databaseErrors()).toEqual([]);
  });
});

describe("the last-seen day at sign-in", () => {
  it("is written at the first sign-in of the day, and not again", async () => {
    const account = await createStoredAccount(store.inner);
    const first = await signIn(account.token);
    expect(store.inner.snapshot()[0]?.lastSeenAt).toBe(utcDay(new Date()));
    expect(store.inner.snapshot()[0]?.lastSeenAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(store.calls.filter((call) => call === "markSeen")).toHaveLength(1);

    // A second sign-in the same day (it replaces the first connection): no second write.
    await signIn(account.token);
    await first.closed;
    expect(store.calls.filter((call) => call === "markSeen")).toHaveLength(1);
  });

  it("is not written for a wrong token", async () => {
    const client = await open();
    client.send({ type: "auth", token: "wrong" });
    await client.closed;
    expect(store.calls).toEqual(["findByTokenHash"]);
  });
});

describe("thanking while the database is down", () => {
  it("closes the socket, counts nothing, and the thanks can be sent again after reconnecting", async () => {
    const { a, b, accountA, accountB, chatId } = await pair();
    store.failing.add("incrementThanks");

    b.send({ type: "thank_partner", chatId });
    expect(await b.closed).toBe(TRY_AGAIN_LATER);
    expect(b.received.map((m) => m.type)).not.toContain("thanks_sent");
    expect(databaseErrors()).toEqual([databaseError("thanks")]);
    expect(store.inner.snapshot().find((x) => x.id === accountA.accountId)?.thanksCount).toBe(0);
    // The listener only sees the venter's connection drop, like any disconnection.
    expect(await a.next()).toEqual({ type: "partner_away", chatId, graceSeconds: 30 });

    // The database is back. The venter reconnects into the same chat and thanks again.
    store.failing.clear();
    const b2 = await open();
    b2.send({ type: "auth", token: accountB.token });
    expect(await b2.next()).toEqual({ type: "auth_ok", accountId: expect.any(String) });
    expect((await b2.next()).type).toBe("chat_resumed");
    expect(await a.next()).toEqual({ type: "partner_back", chatId });

    b2.send({ type: "thank_partner", chatId });
    expect(await b2.next()).toEqual({ type: "thanks_sent", chatId });
    expect(await a.next()).toEqual({ type: "you_were_thanked", chatId });
    expect(store.inner.snapshot().find((x) => x.id === accountA.accountId)?.thanksCount).toBe(1);
  });
});

describe("automatic suspension while the database is down", () => {
  it("keeps and confirms the report, closes the reporter's socket, and logs the code", async () => {
    const { a, b, accountA, chatId } = await pair();
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "كلام سيء" });
    const evidence = await b.next();
    expect((await a.next()).type).toBe("message_ack");

    store.failing.add("setSuspended");
    b.send({
      type: "report",
      chatId,
      reason: "minor",
      messages: [{ messageId: evidence.messageId, text: evidence.text }],
    });
    expect((await b.next()).type).toBe("chat_ended");
    expect(await b.next()).toEqual({ type: "report_received", chatId });
    expect(await b.closed).toBe(TRY_AGAIN_LATER);

    // The report is there for the admin; only the automatic suspension did not happen.
    expect(reports.inner.snapshot()).toHaveLength(1);
    expect(reports.inner.snapshot()[0]?.hasEvidence).toBe(true);
    expect(store.inner.snapshot().find((x) => x.id === accountA.accountId)?.suspended).toBe(false);
    expect(databaseErrors()).toEqual([databaseError("suspend")]);
  });
});

describe("admin routes while the database is down", () => {
  /** One open report against A, filed by B. */
  async function oneReport() {
    const { a, b, accountA, chatId } = await pair();
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "كلام سيء" });
    const evidence = await b.next();
    expect((await a.next()).type).toBe("message_ack");
    b.send({
      type: "report",
      chatId,
      reason: "harassment",
      messages: [{ messageId: evidence.messageId, text: evidence.text }],
    });
    expect((await b.next()).type).toBe("chat_ended");
    expect(await b.next()).toEqual({ type: "report_received", chatId });
    const [report] = reports.inner.snapshot();
    return { reportId: report!.id, accountA };
  }

  it("listing reports answers 503 and logs the code only", async () => {
    await oneReport();
    store.failing.add("findById");
    const response = await admin("GET", "/admin/reports");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
    expect(databaseErrors()).toEqual([databaseError("admin")]);

    store.failing.clear();
    expect((await admin("GET", "/admin/reports")).status).toBe(200);
  });

  it("suspending through a report answers 503, and the report stays open", async () => {
    const { reportId, accountA } = await oneReport();
    store.failing.add("setSuspended");
    const response = await admin("POST", `/admin/reports/${reportId}/resolve`, { action: "suspend" });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
    expect(reports.inner.snapshot()[0]?.status).toBe("open");
    expect(store.inner.snapshot().find((x) => x.id === accountA.accountId)?.suspended).toBe(false);
    expect(databaseErrors()).toEqual([databaseError("admin")]);

    // It can simply be done again when the database is back.
    store.failing.clear();
    expect((await admin("POST", `/admin/reports/${reportId}/resolve`, { action: "suspend" })).status).toBe(200);
    expect(store.inner.snapshot().find((x) => x.id === accountA.accountId)?.suspended).toBe(true);
  });

  it("lifting a suspension answers 503", async () => {
    const { accountA } = await oneReport();
    store.failing.add("setSuspended");
    const response = await admin("POST", `/admin/accounts/${accountA.accountId}/unsuspend`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
    expect(databaseErrors()).toEqual([databaseError("admin")]);
  });

  it("other answers are unchanged: 401 without the token, 404 for an unknown report", async () => {
    expect((await fetch(`${httpUrl}/admin/reports`)).status).toBe(401);
    const missing = await admin("POST", "/admin/reports/00000000-0000-4000-8000-000000000000/resolve", {
      action: "dismiss",
    });
    expect(missing.status).toBe(404);
    expect(databaseErrors()).toEqual([]);
  });
});

describe("blocks while the database is down", () => {
  const join = (client: Client, role: string, gender: string) =>
    client.send({ type: "join_queue", kind: "venting", role, gender, sameGenderOnly: false });

  it("signing in fails like the account store: closed with 'try again later', no message", async () => {
    const account = await createStoredAccount(store.inner);
    blocks.failing.add("load");
    const client = await open();
    client.send({ type: "auth", token: account.token });
    expect(await client.closed).toBe(TRY_AGAIN_LATER);
    expect(client.received).toEqual([]);
    expect(databaseErrors()).toEqual([databaseError("auth")]);

    blocks.failing.clear();
    await signIn(account.token);
  });

  it("a block that cannot be saved ends the chat, is not confirmed, and still holds in this server", async () => {
    const { a, b, accountA, accountB, chatId } = await pair();
    blocks.failing.add("block");

    b.send({ type: "block_partner", chatId });
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "you_ended" });
    expect(await b.closed).toBe(TRY_AGAIN_LATER);
    expect(b.received.map((m) => m.type)).not.toContain("blocked");
    expect(await a.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });
    expect(databaseErrors()).toEqual([databaseError("block")]);

    // The two are never matched again by this server.
    blocks.failing.clear();
    const b2 = await signIn(accountB.token);
    join(a, "listener", "male");
    expect(await a.next()).toEqual({ type: "queued" });
    join(b2, "venter", "female");
    expect(await b2.next()).toEqual({ type: "queued" });
    expect(blocks.isBlocked(accountA.accountId, accountB.accountId)).toBe(true);

    // Blocking again after reconnecting is harmless, and now it is confirmed.
    b2.send({ type: "leave_queue" });
    expect(await b2.next()).toEqual({ type: "queue_left" });
    b2.send({ type: "block_partner", chatId });
    expect(await b2.next()).toEqual({ type: "blocked", chatId });
  });

  it("a report whose block cannot be saved is still stored and confirmed, then the socket closes", async () => {
    const { b, accountA, accountB, chatId } = await pair();
    blocks.failing.add("block");
    b.send({ type: "report", chatId, reason: "spam", messages: [] });
    expect((await b.next()).type).toBe("chat_ended");
    expect(await b.next()).toEqual({ type: "report_received", chatId });
    expect(await b.closed).toBe(TRY_AGAIN_LATER);
    expect(reports.inner.snapshot()).toHaveLength(1);
    expect(blocks.isBlocked(accountA.accountId, accountB.accountId)).toBe(true);
    expect(databaseErrors()).toEqual([databaseError("block")]);
  });
});

describe("reports while the database is down", () => {
  for (const method of ["hasReport", "countReportsByReporterAfter", "add"] as const) {
    it(`a failing ${method} stores nothing, ends nothing, confirms nothing, and closes the socket`, async () => {
      const { a, b, accountA, accountB, chatId } = await pair();
      reports.failing.add(method);
      const before = b.received.length;

      b.send({ type: "report", chatId, reason: "spam", messages: [] });
      expect(await b.closed).toBe(TRY_AGAIN_LATER);
      expect(b.received.slice(before)).toEqual([]);
      expect(reports.inner.snapshot()).toEqual([]);
      expect(blocks.isBlocked(accountA.accountId, accountB.accountId)).toBe(false);
      // The chat was not ended: A only sees B's connection drop.
      expect(await a.next()).toEqual({ type: "partner_away", chatId, graceSeconds: 30 });
      expect(databaseErrors()).toEqual([databaseError("report")]);

      // The database is back: B reconnects into the chat and the report goes through.
      reports.failing.clear();
      const b2 = await open();
      b2.send({ type: "auth", token: accountB.token });
      expect(await b2.next()).toEqual({ type: "auth_ok", accountId: expect.any(String) });
      expect((await b2.next()).type).toBe("chat_resumed");
      expect(await a.next()).toEqual({ type: "partner_back", chatId });
      b2.send({ type: "report", chatId, reason: "spam", messages: [] });
      expect((await b2.next()).type).toBe("chat_ended");
      expect(await b2.next()).toEqual({ type: "report_received", chatId });
      expect(reports.inner.snapshot()).toHaveLength(1);
    });
  }

  it("the daily report limit is counted from the stored reports", async () => {
    const { b, accountB, chatId } = await pair();
    // Ten reports by B in the last 24 hours, made before this chat (for example before a restart).
    for (let i = 0; i < 10; i++) {
      await reports.inner.add({
        reportedAccountId: "someone",
        reporterAccountId: accountB.accountId,
        chatId: `earlier-${i}`,
        reason: "spam",
        messages: [],
        unverifiedCount: 0,
        hasEvidence: false,
        priority: false,
        createdAt: Date.now() - 60_000,
      });
    }
    b.send({ type: "report", chatId, reason: "spam", messages: [] });
    expect(await b.next()).toEqual({ type: "error", code: "rate_limited" });
    expect(reports.inner.snapshot()).toHaveLength(10);
  });
});

describe("deleting an account while the database is down", () => {
  const ACCOUNT_DELETED = 4003;

  it("nothing is deleted and nothing is confirmed: the socket closes, and the token still works", async () => {
    const { a, b, accountA, accountB, chatId } = await pair();
    await blocks.block(accountA.accountId, "someone");
    store.failing.add("delete");

    a.send({ type: "delete_account" });
    // The chat is over either way: the user asked to leave.
    expect(await a.next()).toEqual({ type: "chat_ended", chatId, reason: "you_ended" });
    expect(await a.closed).toBe(TRY_AGAIN_LATER);
    expect(a.received.map((message) => message.type)).not.toContain("account_deleted");
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });
    expect(databaseErrors()).toEqual([databaseError("delete_account")]);

    // The account is whole: its row, its token, its blocks.
    expect(await store.inner.findById(accountA.accountId)).toBeDefined();
    expect(blocks.isBlocked(accountA.accountId, "someone")).toBe(true);

    // The partner's report in the meantime is about an account that still exists.
    b.send({ type: "report", chatId, reason: "spam", messages: [] });
    expect(await b.next()).toEqual({ type: "report_received", chatId });
    expect(reports.inner.snapshot()[0]?.reportedAccountId).toBe(accountA.accountId);
    expect(reports.inner.snapshot()[0]?.reporterAccountId).toBe(accountB.accountId);

    // The database is back: the app signs in with the same token and asks again.
    store.failing.clear();
    const again = await signIn(accountA.token);
    again.send({ type: "delete_account" });
    expect(await again.next()).toEqual({ type: "account_deleted" });
    expect(await again.closed).toBe(ACCOUNT_DELETED);
    expect(await store.inner.findById(accountA.accountId)).toBeUndefined();
    expect(reports.inner.snapshot()[0]?.reportedAccountId).toBeNull();
    expect(blocks.isBlocked(accountA.accountId, "someone")).toBe(false);
  });

  it("logs the code only, whatever the store throws, and never the token or its hash", async () => {
    const account = await createStoredAccount(store.inner);
    const client = await signIn(account.token);
    store.failing.add("delete");
    store.error = () => Object.assign(new Error(`delete failed ${LEAK}`), { code: "ECONNRESET", detail: LEAK });

    client.send({ type: "delete_account" });
    expect(await client.closed).toBe(TRY_AGAIN_LATER);

    const all = logLines.join("\n");
    expect(databaseErrors()).toEqual([databaseError("delete_account", "ECONNRESET")]);
    expect(all).not.toContain(LEAK);
    expect(all).not.toContain("delete failed");
    expect(all).not.toContain(account.token);
    expect(all).not.toContain(hashToken(account.token));
  });

  it.each(["reports", "blocks"] as const)(
    "the account row is gone but the %s cleanup fails: the deletion stands and is confirmed",
    async (which) => {
      const account = await createStoredAccount(store.inner);
      const client = await signIn(account.token);
      if (which === "reports") reports.failing.add("forgetAccount");
      else blocks.failing.add("forgetAccount");

      client.send({ type: "delete_account" });
      expect(await client.next()).toEqual({ type: "account_deleted" });
      expect(await client.closed).toBe(ACCOUNT_DELETED);

      expect(await store.inner.findById(account.accountId)).toBeUndefined();
      expect(databaseErrors()).toEqual([databaseError("delete_account_cleanup")]);
      // The token is dead: the app is told so, and must not be told "try again later".
      const again = await open();
      again.send({ type: "auth", token: account.token });
      expect(await again.next()).toEqual({ type: "error", code: "auth_failed" });
    },
  );

  it("the admin's delete answers 503, logs the code only, and deletes nothing", async () => {
    const account = await createStoredAccount(store.inner);
    const client = await signIn(account.token);
    store.failing.add("delete");

    const response = await admin("POST", `/admin/accounts/${account.accountId}/delete`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
    expect(databaseErrors()).toEqual([databaseError("admin")]);
    expect(await store.inner.findById(account.accountId)).toBeDefined();
    // The owner's phone was told nothing, and is still connected.
    expect(client.received.map((message) => message.type)).toEqual(["auth_ok"]);
    client.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await client.next()).toEqual({ type: "queued" });
  });

  it("the stores are asked in this order: the account row first", async () => {
    const account = await createStoredAccount(store.inner);
    const client = await signIn(account.token);
    store.calls.length = 0;
    client.send({ type: "delete_account" });
    expect(await client.next()).toEqual({ type: "account_deleted" });
    expect(store.calls).toEqual(["delete"]);
  });
});

describe("the hourly retention job while the database is down", () => {
  it("logs the code only, deletes nothing, and the next run works", async () => {
    await app.close();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      vi.setSystemTime(new Date("2026-11-28T03:00:00.000Z"));
      reports = new FlakyReportStore();
      logLines = [];
      app = await buildApp({
        accounts: store,
        blocks,
        reports,
        filter: passThroughFilter,
        logStream: { write: (line) => void logLines.push(line) },
      });
      const old = await reports.inner.add({
        reportedAccountId: "a",
        reporterAccountId: "b",
        chatId: "c",
        reason: "harassment",
        messages: [{ messageId: "m", from: "reported", text: "نص قديم" }],
        unverifiedCount: 0,
        hasEvidence: true,
        priority: false,
        createdAt: Date.parse("2026-08-01T00:00:00.000Z"),
      });

      reports.failing.add("deleteTextBefore");
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect(databaseErrors()).toEqual([databaseError("report_purge")]);
      expect((await reports.inner.get(old.id))?.messages).toHaveLength(1);

      reports.failing.clear();
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect((await reports.inner.get(old.id))?.messages).toEqual([]);
      expect(logs().some((entry) => entry["event"] === "report_text_deleted" && entry["reports"] === 1)).toBe(true);
      expect(logLines.join("\n")).not.toContain("نص قديم");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the hourly cleanup of inactive accounts while the database is down", () => {
  const OLD = { thanksCount: 0, suspended: false, createdAt: new Date("2024-01-01T00:00:00.000Z"), lastSeenAt: "2024-06-01" };

  async function restartWithFakeClock(): Promise<void> {
    await app.close();
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-11-30T03:00:00.000Z"));
    logLines = [];
    app = await buildApp({
      accounts: store,
      blocks,
      reports,
      filter: passThroughFilter,
      logStream: { write: (line) => void logLines.push(line) },
    });
  }

  it("listing fails: the code is logged, nothing is deleted, the report job still runs, and the next run works", async () => {
    await restartWithFakeClock();
    try {
      await store.inner.insert({ ...OLD, id: "inactive-1", tokenHash: hashToken("t1") });
      const oldReport = await reports.inner.add({
        reportedAccountId: "someone",
        reporterAccountId: "someone-else",
        chatId: "c",
        reason: "spam",
        messages: [{ messageId: "m", from: "reported", text: "old text" }],
        unverifiedCount: 0,
        hasEvidence: true,
        priority: false,
        createdAt: Date.parse("2026-08-01T00:00:00.000Z"),
      });

      store.failing.add("listInactive");
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect(databaseErrors()).toEqual([databaseError("inactive_cleanup")]);
      expect(await store.inner.findById("inactive-1")).toBeDefined();
      // The other half of the hourly cleanup is not held up.
      expect((await reports.inner.get(oldReport.id))?.messages).toEqual([]);

      store.failing.clear();
      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect(await store.inner.findById("inactive-1")).toBeUndefined();
      expect(logs().some((entry) => entry["event"] === "inactive_accounts_deleted" && entry["accounts"] === 1)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a delete fails half way: what was deleted stays deleted, the rest waits for the next run", async () => {
    await restartWithFakeClock();
    try {
      await store.inner.insert({ ...OLD, id: "a-first", tokenHash: hashToken("t1"), lastSeenAt: "2024-01-01" });
      await store.inner.insert({ ...OLD, id: "b-second", tokenHash: hashToken("t2"), lastSeenAt: "2024-02-01" });
      // The first delete works, the second throws.
      let deletes = 0;
      const realDelete = store.inner.delete.bind(store.inner);
      store.inner.delete = async (id: string) => {
        deletes += 1;
        if (deletes === 2) throw new StoreUnavailableError("57P01");
        return realDelete(id);
      };

      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect(databaseErrors()).toEqual([databaseError("inactive_cleanup")]);
      expect(await store.inner.findById("a-first")).toBeUndefined();
      expect(await store.inner.findById("b-second")).toBeDefined();

      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect(await store.inner.findById("b-second")).toBeUndefined();
      // Never an account id in the log.
      expect(logLines.join("\n")).not.toContain("a-first");
      expect(logLines.join("\n")).not.toContain("b-second");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("admin routes while the report store is down", () => {
  it("listing and resolving answer 503 and log the code only", async () => {
    reports.failing.add("list");
    expect((await admin("GET", "/admin/reports")).status).toBe(503);
    reports.failing.clear();
    reports.failing.add("get");
    const resolve = await admin("POST", "/admin/reports/00000000-0000-4000-8000-000000000000/resolve", {
      action: "dismiss",
    });
    expect(resolve.status).toBe(503);
    expect(await resolve.json()).toEqual({ error: "unavailable" });
    expect(databaseErrors()).toEqual([databaseError("admin"), databaseError("admin")]);
  });
});
