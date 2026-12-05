import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { InMemoryAccountStore, type AccountStore } from "./accounts.js";
import { buildApp } from "./app.js";
import { InMemoryBlockStore, type BlockStore } from "./blocks.js";
import { passThroughFilter } from "./chat.js";
import { PgAccountStore } from "./db/account-store.js";
import { PgBlockStore } from "./db/block-store.js";
import { PgReportStore } from "./db/report-store.js";
import { createTestDatabase, TEST_DATABASE_TIMEOUT_MS, type TestDatabase } from "./db/testing.js";
import { CLOSE_CODES, parseClientMessage } from "./protocol.js";
import { InMemoryReportStore, type ReportStore } from "./reports.js";

// delete_account, end to end over real WebSockets (docs/protocol.md, "Deleting the account").
// Every test runs twice: with the in-memory stores, and with the PostgreSQL stores on PGlite,
// where the foreign keys do part of the work.

const ADMIN_TOKEN = "admin-token-for-tests-0123456789";
const DAY = 24 * 60 * 60 * 1000;

interface Account {
  accountId: string;
  token: string;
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
      const timer = setTimeout(() => reject(new Error("timed out waiting for a message")), 3000);
      this.waiters.push((message) => {
        clearTimeout(timer);
        resolve(message);
      });
    });
  }

  /** Waits a little and checks that nothing else arrived. */
  async expectQuiet(ms = 80): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
    expect(this.inbox).toEqual([]);
  }
}

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
}, TEST_DATABASE_TIMEOUT_MS);
afterAll(async () => {
  await database.close();
});

describe("the delete_account message", () => {
  it("is a message with a type and nothing else", () => {
    expect(parseClientMessage('{"type":"delete_account"}')).toEqual({ ok: true, message: { type: "delete_account" } });
    // Anything a client adds is dropped, like in every other message.
    expect(parseClientMessage('{"type":"delete_account","accountId":"someone-else"}')).toEqual({
      ok: true,
      message: { type: "delete_account" },
    });
  });

  it("has its own close code", () => {
    expect(CLOSE_CODES.accountDeleted).toBe(4003);
    expect(new Set(Object.values(CLOSE_CODES)).size).toBe(Object.values(CLOSE_CODES).length);
  });
});

describe.each(["in memory", "PostgreSQL"] as const)("deleting an account (%s)", (storage) => {
  let app: FastifyInstance;
  let accounts: AccountStore;
  let blocks: BlockStore;
  let reports: ReportStore;
  let logLines: string[];
  let httpUrl: string;
  let wsUrl: string;
  let sockets: WebSocket[];

  beforeEach(async () => {
    if (storage === "PostgreSQL") {
      await database.reset();
      accounts = new PgAccountStore(database.db);
      blocks = new PgBlockStore(database.db);
      reports = new PgReportStore(database.db);
    } else {
      accounts = new InMemoryAccountStore();
      blocks = new InMemoryBlockStore();
      reports = new InMemoryReportStore();
    }
    logLines = [];
    sockets = [];
    app = await buildApp({
      accounts,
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

  async function newAccount(): Promise<Account> {
    const response = await fetch(`${httpUrl}/v1/accounts`, { method: "POST" });
    expect(response.status).toBe(201);
    return (await response.json()) as Account;
  }

  async function open(): Promise<Client> {
    const ws = new WebSocket(wsUrl);
    sockets.push(ws);
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    return new Client(ws);
  }

  async function signIn(account: Account): Promise<Client> {
    const client = await open();
    client.send({ type: "auth", token: account.token });
    expect(await client.next()).toEqual({ type: "auth_ok", accountId: account.accountId });
    return client;
  }

  async function newClient(): Promise<{ account: Account; client: Client }> {
    const account = await newAccount();
    return { account, client: await signIn(account) };
  }

  /** Puts both in a venting chat: `listener` listens, `venter` vents. Returns the chat id. */
  async function match(listener: Client, venter: Client): Promise<string> {
    listener.send({ type: "join_queue", kind: "venting", role: "listener", gender: "male", sameGenderOnly: false });
    expect(await listener.next()).toEqual({ type: "queued" });
    venter.send({ type: "join_queue", kind: "venting", role: "venter", gender: "female", sameGenderOnly: false });
    const matched = await listener.next();
    expect(matched.type).toBe("matched");
    expect((await venter.next()).type).toBe("matched");
    return matched.chatId as string;
  }

  /** `from` sends one message to `to`. Returns it as a report would carry it. */
  async function say(from: Client, to: Client, chatId: string, text: string): Promise<{ messageId: string; text: string }> {
    from.send({ type: "send_message", chatId, clientMessageId: randomUUID(), text });
    const delivered = await to.next();
    expect(delivered).toMatchObject({ type: "message", chatId, text });
    expect((await from.next()).type).toBe("message_ack");
    return { messageId: delivered.messageId as string, text };
  }

  /** Sends delete_account and checks the whole answer: the message, then the close code. */
  async function deleteAccount(client: Client): Promise<void> {
    client.send({ type: "delete_account" });
    expect(await client.next()).toEqual({ type: "account_deleted" });
    expect(await client.closed).toBe(CLOSE_CODES.accountDeleted);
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

  /** PostgreSQL only: the id is in no row of any table. */
  async function expectIdNowhere(accountId: string): Promise<void> {
    if (storage !== "PostgreSQL") return;
    for (const table of ["accounts", "blocks", "reports", "report_messages"]) {
      const rows = (await database.client.query(`SELECT * FROM ${table}`)).rows;
      expect(JSON.stringify(rows)).not.toContain(accountId);
    }
  }

  it("auth_ok tells the account its own id", async () => {
    const account = await newAccount();
    const client = await open();
    client.send({ type: "auth", token: account.token });
    expect(await client.next()).toEqual({ type: "auth_ok", accountId: account.accountId });
  });

  it("answers account_deleted, closes the socket, and the token never signs in again", async () => {
    const { account, client } = await newClient();

    await deleteAccount(client);

    expect(await accounts.findById(account.accountId)).toBeUndefined();
    await expectIdNowhere(account.accountId);

    // The same token: unknown, exactly like a token that never existed.
    const again = await open();
    again.send({ type: "auth", token: account.token });
    expect(await again.next()).toEqual({ type: "error", code: "auth_failed" });
    expect(await again.closed).toBe(CLOSE_CODES.authFailed);
  });

  it("is refused before auth, like any first message that is not auth", async () => {
    const account = await newAccount();
    const client = await open();
    client.send({ type: "delete_account" });
    expect(await client.next()).toEqual({ type: "error", code: "not_authenticated" });
    expect(await client.closed).toBe(CLOSE_CODES.authFailed);
    expect(await accounts.findById(account.accountId)).toBeDefined();
  });

  it("deletes this account only: others keep working, and a new account is a different one", async () => {
    const { account: gone, client } = await newClient();
    const { account: kept, client: other } = await newClient();

    await deleteAccount(client);

    expect(await accounts.findById(kept.accountId)).toBeDefined();
    other.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await other.next()).toEqual({ type: "queued" });

    const fresh = await newAccount();
    expect(fresh.accountId).not.toBe(gone.accountId);
    await signIn(fresh);
  });

  it("in a chat: the chat ends, and the partner learns only that it ended", async () => {
    const { client: a } = await newClient();
    const { client: b } = await newClient();
    const chatId = await match(a, b);

    a.send({ type: "delete_account" });
    expect(await a.next()).toEqual({ type: "chat_ended", chatId, reason: "you_ended" });
    expect(await a.next()).toEqual({ type: "account_deleted" });
    expect(await a.closed).toBe(CLOSE_CODES.accountDeleted);

    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });
    await b.expectQuiet();
    // The partner is free again at once: no grace period for a deleted account.
    b.send({ type: "join_queue", kind: "boredom", gender: "female", sameGenderOnly: false });
    expect(await b.next()).toEqual({ type: "queued" });
  });

  it("while waiting: it leaves the queue, so nobody is matched with a deleted account", async () => {
    const { client: a } = await newClient();
    a.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await a.next()).toEqual({ type: "queued" });

    await deleteAccount(a);

    const { client: b } = await newClient();
    b.send({ type: "join_queue", kind: "boredom", gender: "female", sameGenderOnly: false });
    expect(await b.next()).toEqual({ type: "queued" });
    await b.expectQuiet();
  });

  it("deletes its blocks in both directions, and leaves other people's blocks", async () => {
    const { account: gone, client } = await newClient();
    const { account: sara } = await newClient();
    const { account: omar } = await newClient();
    await blocks.block(gone.accountId, sara.accountId);
    await blocks.block(omar.accountId, gone.accountId);
    await blocks.block(sara.accountId, omar.accountId);

    await deleteAccount(client);

    expect(blocks.isBlocked(gone.accountId, sara.accountId)).toBe(false);
    expect(blocks.isBlocked(omar.accountId, gone.accountId)).toBe(false);
    expect(blocks.isBlocked(sara.accountId, omar.accountId)).toBe(true);
    if (storage === "PostgreSQL") {
      expect((await database.client.query("SELECT blocker_id, blocked_id FROM blocks")).rows).toEqual([
        { blocker_id: sara.accountId, blocked_id: omar.accountId },
      ]);
    }
    await expectIdNowhere(gone.accountId);
  });

  it("keeps the reports: those it made and those about it, without its id", async () => {
    const { account: gone, client: a } = await newClient();
    const { account: reporter, client: b } = await newClient();
    const { account: reported, client: c } = await newClient();

    // b reports a, with a message a wrote.
    const first = await match(a, b);
    const evidenceAgainstA = await say(a, b, first, "a message written by the account that will be deleted");
    b.send({ type: "report", chatId: first, reason: "harassment", messages: [evidenceAgainstA] });
    expect((await b.next()).type).toBe("chat_ended");
    expect(await b.next()).toEqual({ type: "report_received", chatId: first });
    expect((await a.next()).type).toBe("chat_ended");

    // a reports c, with a message c wrote.
    const second = await match(a, c);
    const evidenceAgainstC = await say(c, a, second, "a message written by someone else");
    a.send({ type: "report", chatId: second, reason: "spam", messages: [evidenceAgainstC] });
    expect((await a.next()).type).toBe("chat_ended");
    expect(await a.next()).toEqual({ type: "report_received", chatId: second });

    await deleteAccount(a);

    const all = await reports.list();
    expect(all).toHaveLength(2);
    const aboutGone = all.find((report) => report.chatId === first);
    const byGone = all.find((report) => report.chatId === second);
    // The evidence against the deleted account is whole. The report no longer says who it is about.
    expect(aboutGone).toMatchObject({
      reportedAccountId: null,
      reporterAccountId: reporter.accountId,
      reason: "harassment",
      hasEvidence: true,
      status: "open",
      textDeletedAt: null,
      messages: [{ messageId: evidenceAgainstA.messageId, from: "reported", text: evidenceAgainstA.text }],
    });
    // The report it made is about someone else: untouched, except that it no longer says who made it.
    expect(byGone).toMatchObject({
      reportedAccountId: reported.accountId,
      reporterAccountId: null,
      reason: "spam",
      hasEvidence: true,
      messages: [{ messageId: evidenceAgainstC.messageId, from: "reported", text: evidenceAgainstC.text }],
    });
    // It still counts toward the suspension of the person it is about.
    expect(await reports.countDistinctReportersWithEvidence(reported.accountId, 0)).toBe(1);
    await expectIdNowhere(gone.accountId);

    // The admin still sees both, and can only dismiss the one about the deleted account.
    const listed = (await (await admin("GET", "/admin/reports")).json()) as { reports: any[] };
    const adminAboutGone = listed.reports.find((report) => report.id === aboutGone?.id);
    expect(adminAboutGone).toMatchObject({ reportedAccountId: null, reportedAccountSuspended: false, hasEvidence: true });
    expect(adminAboutGone.messages).toEqual([{ from: "reported", text: evidenceAgainstA.text }]);
    expect(JSON.stringify(listed)).not.toContain(gone.accountId);

    const suspend = await admin("POST", `/admin/reports/${aboutGone?.id}/resolve`, { action: "suspend" });
    expect(suspend.status).toBe(409);
    expect(await suspend.json()).toEqual({ error: "account_deleted" });
    expect((await reports.get(aboutGone?.id ?? ""))?.status).toBe("open");
    const dismiss = await admin("POST", `/admin/reports/${aboutGone?.id}/resolve`, { action: "dismiss" });
    expect(dismiss.status).toBe(200);
    expect((await reports.get(aboutGone?.id ?? ""))?.status).toBe("dismissed");
  });

  it("deleting the account does not escape a report: the last partner can still report, with evidence", async () => {
    const { account: gone, client: a } = await newClient();
    const { account: reporter, client: b } = await newClient();
    const chatId = await match(a, b);
    const evidence = await say(a, b, chatId, "something abusive, then the account is deleted at once");
    const mine = await say(b, a, chatId, "the partner's own message");

    a.send({ type: "delete_account" });
    expect((await a.next()).type).toBe("chat_ended");
    expect(await a.next()).toEqual({ type: "account_deleted" });
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });

    // "minor" with evidence would suspend an existing account. Here there is nothing to suspend
    // and nothing to block: the report must simply be stored, and the reporter stays connected.
    b.send({ type: "report", chatId, reason: "minor", messages: [evidence, mine] });
    expect(await b.next()).toEqual({ type: "report_received", chatId });
    await b.expectQuiet();
    expect(b.ws.readyState).toBe(WebSocket.OPEN);

    const [report] = await reports.list();
    expect(await reports.list()).toHaveLength(1);
    expect(report).toMatchObject({
      reportedAccountId: null,
      reporterAccountId: reporter.accountId,
      reason: "minor",
      hasEvidence: true,
      priority: false,
      unverifiedCount: 0,
      messages: [
        { messageId: evidence.messageId, from: "reported", text: evidence.text },
        { messageId: mine.messageId, from: "reporter", text: mine.text },
      ],
    });
    expect(blocks.isBlocked(reporter.accountId, gone.accountId)).toBe(false);
    expect(logs().some((entry) => entry["event"] === "database_error")).toBe(false);
    expect(logs().some((entry) => entry["event"] === "account_suspended")).toBe(false);
    await expectIdNowhere(gone.accountId);

    // Once only, like any report.
    b.send({ type: "report", chatId, reason: "minor", messages: [evidence] });
    expect(await b.next()).toEqual({ type: "error", code: "already_reported" });
  });

  it("the last partner can still block and thank: both are confirmed, and nothing is stored", async () => {
    const { account: gone, client: a } = await newClient();
    const { account: partner, client: b } = await newClient();
    const chatId = await match(a, b);

    a.send({ type: "delete_account" });
    expect((await a.next()).type).toBe("chat_ended");
    expect(await a.next()).toEqual({ type: "account_deleted" });
    expect((await b.next()).type).toBe("chat_ended");

    // b was the one venting, so b may thank the listener.
    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "thanks_sent", chatId });
    b.send({ type: "block_partner", chatId });
    expect(await b.next()).toEqual({ type: "blocked", chatId });

    expect(blocks.isBlocked(partner.accountId, gone.accountId)).toBe(false);
    expect(logs().some((entry) => entry["event"] === "database_error")).toBe(false);
    await expectIdNowhere(gone.accountId);
  });

  it("a suspended account can delete itself, and the report that suspended it stays", async () => {
    const { account: gone, client: a } = await newClient();
    const { client: b } = await newClient();
    const chatId = await match(a, b);
    const evidence = await say(a, b, chatId, "a message from the account that gets suspended");
    b.send({ type: "report", chatId, reason: "minor", messages: [evidence] });
    // The report ends the chat; the suspension follows it.
    expect(await a.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "you_ended" });
    expect(await b.next()).toEqual({ type: "report_received", chatId });
    expect((await accounts.findById(gone.accountId))?.suspended).toBe(true);
    a.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await a.next()).toEqual({ type: "error", code: "account_suspended" });

    await deleteAccount(a);

    expect(await accounts.findById(gone.accountId)).toBeUndefined();
    const [report] = await reports.list();
    expect(report).toMatchObject({ reportedAccountId: null, reason: "minor", hasEvidence: true });
    expect(report?.messages).toHaveLength(1);
    await expectIdNowhere(gone.accountId);
  });

  it("the log line of a deletion names no account, and no later line holds the id", async () => {
    const { account, client } = await newClient();
    const { client: other } = await newClient();
    const chatId = await match(client, other);
    const before = logLines.length;

    client.send({ type: "delete_account" });
    expect((await client.next()).type).toBe("chat_ended");
    expect(await client.next()).toEqual({ type: "account_deleted" });
    expect(await client.closed).toBe(CLOSE_CODES.accountDeleted);
    expect((await other.next()).type).toBe("chat_ended");
    other.send({ type: "block_partner", chatId });
    expect(await other.next()).toEqual({ type: "blocked", chatId });

    const deletion = logs().filter((entry) => entry["event"] === "account_deleted");
    expect(deletion).toHaveLength(1);
    expect(Object.keys(deletion[0] ?? {}).sort()).toEqual(["by", "event", "hostname", "level", "pid", "time"]);
    expect(deletion[0]?.["by"]).toBe("owner");
    const index = logs().findIndex((entry) => entry["event"] === "account_deleted");
    expect(index).toBeGreaterThanOrEqual(before);
    // After the deletion line, the id never appears again (not even in "disconnected").
    expect(logLines.slice(index).join("\n")).not.toContain(account.accountId);
  });

  describe("by the admin, for an owner who asked by email with their account id", () => {
    it("does what delete_account does, and a phone still signed in is told", async () => {
      const { account: gone, client: a } = await newClient();
      const { account: reporter, client: b } = await newClient();
      const chatId = await match(a, b);
      const evidence = await say(a, b, chatId, "a message from the account the admin will delete");
      b.send({ type: "report", chatId, reason: "spam", messages: [evidence] });
      expect((await b.next()).type).toBe("chat_ended");
      expect(await b.next()).toEqual({ type: "report_received", chatId });
      expect((await a.next()).type).toBe("chat_ended");
      await blocks.block(gone.accountId, reporter.accountId);

      const response = await admin("POST", `/admin/accounts/${gone.accountId}/delete`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ deleted: true });

      // The phone learns it at once, so the app wipes itself and returns to Welcome.
      expect(await a.next()).toEqual({ type: "account_deleted" });
      expect(await a.closed).toBe(CLOSE_CODES.accountDeleted);

      expect(await accounts.findById(gone.accountId)).toBeUndefined();
      expect(blocks.isBlocked(gone.accountId, reporter.accountId)).toBe(false);
      const [report] = await reports.list();
      expect(report).toMatchObject({ reportedAccountId: null, reporterAccountId: reporter.accountId, hasEvidence: true });
      expect(report?.messages).toHaveLength(1);
      await expectIdNowhere(gone.accountId);

      // Neither log line of the deletion names the account.
      const lines = logs().filter((entry) => ["account_deleted", "admin_account_deleted"].includes(String(entry["event"])));
      expect(lines.map((entry) => entry["event"])).toEqual(["account_deleted", "admin_account_deleted"]);
      expect(lines[0]?.["by"]).toBe("admin");
      expect(JSON.stringify(lines)).not.toContain(gone.accountId);
    });

    it("works for an account that is not connected: its token never signs in again", async () => {
      const account = await newAccount();
      expect((await admin("POST", `/admin/accounts/${account.accountId}/delete`)).status).toBe(200);
      expect(await accounts.findById(account.accountId)).toBeUndefined();

      const client = await open();
      client.send({ type: "auth", token: account.token });
      expect(await client.next()).toEqual({ type: "error", code: "auth_failed" });
    });

    it("answers 404 for an id that is not an account, and deletes nothing", async () => {
      const account = await newAccount();
      for (const id of [randomUUID(), "not-an-account-id"]) {
        const response = await admin("POST", `/admin/accounts/${id}/delete`);
        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({ error: "account_not_found" });
      }
      // Twice is the same as an unknown id.
      expect((await admin("POST", `/admin/accounts/${account.accountId}/delete`)).status).toBe(200);
      expect((await admin("POST", `/admin/accounts/${account.accountId}/delete`)).status).toBe(404);
    });

    it("needs the admin token", async () => {
      const account = await newAccount();
      const response = await fetch(`${httpUrl}/admin/accounts/${account.accountId}/delete`, { method: "POST" });
      expect(response.status).toBe(401);
      expect(await accounts.findById(account.accountId)).toBeDefined();
    });
  });

  it("the retention job removes a report about a deleted account when it turns 90 days old", async () => {
    const { client: a } = await newClient();
    const { account: reporter, client: b } = await newClient();
    const chatId = await match(a, b);
    const evidence = await say(a, b, chatId, "evidence that must be kept for 90 days, not longer");
    b.send({ type: "report", chatId, reason: "hate", messages: [evidence] });
    expect((await b.next()).type).toBe("chat_ended");
    expect(await b.next()).toEqual({ type: "report_received", chatId });
    expect((await a.next()).type).toBe("chat_ended");
    await deleteAccount(a);

    const [report] = await reports.list();
    const created = report?.createdAt ?? 0;
    // The job's own call (app.ts runs it every hour with these arguments): one day before the
    // report is 90 days old, nothing happens to it.
    const early = created + 89 * DAY;
    expect(await reports.deleteTextBefore(early - 90 * DAY, early)).toBe(0);
    expect((await reports.get(report?.id ?? ""))?.messages).toHaveLength(1);

    const late = created + 90 * DAY + 1;
    expect(await reports.deleteTextBefore(late - 90 * DAY, late)).toBe(1);
    expect(await reports.list()).toEqual([]);
    // The reporter's daily count of reports does not need the row either.
    expect(await reports.countReportsByReporterAfter(reporter.accountId, late - DAY)).toBe(0);
    if (storage === "PostgreSQL") {
      expect((await database.client.query("SELECT count(*)::int AS count FROM report_messages")).rows).toEqual([
        { count: 0 },
      ]);
    }
  });
});

describe("the hourly retention job and deleted accounts", () => {
  it("removes expired reports about deleted accounts, and keeps the others without text", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    const reports = new InMemoryReportStore();
    const logLines: string[] = [];
    const app = await buildApp({
      reports,
      filter: passThroughFilter,
      logStream: { write: (line) => void logLines.push(line) },
    });
    try {
      vi.setSystemTime(new Date("2026-11-28T03:00:00.000Z"));
      const old = Date.parse("2026-08-01T00:00:00.000Z");
      const base = {
        chatId: "chat",
        reason: "harassment" as const,
        messages: [{ messageId: "m", from: "reported" as const, text: "old evidence" }],
        unverifiedCount: 0,
        hasEvidence: true,
        priority: false,
        createdAt: old,
      };
      const aboutDeleted = await reports.add({ ...base, reportedAccountId: null, reporterAccountId: "reporter" });
      const aboutExisting = await reports.add({ ...base, reportedAccountId: "someone", reporterAccountId: null });

      await vi.advanceTimersByTimeAsync(60 * 60 * 1000);

      expect(await reports.get(aboutDeleted.id)).toBeUndefined();
      expect(await reports.get(aboutExisting.id)).toMatchObject({ messages: [], reporterAccountId: null });
      expect(logLines.join("\n")).not.toContain("old evidence");
    } finally {
      vi.useRealTimers();
      await app.close();
    }
  });
});
