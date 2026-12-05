import { randomBytes, randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { hashToken, inactiveBeforeDay, InMemoryAccountStore, type AccountStore } from "./accounts.js";
import { buildApp, type AppOptions } from "./app.js";
import { InMemoryBlockStore, type BlockStore } from "./blocks.js";
import { passThroughFilter } from "./chat.js";
import { DEFAULT_INACTIVE_ACCOUNT_MONTHS, INACTIVE_ACCOUNT_BATCH, loadConfig, REPORT_PURGE_INTERVAL_MS } from "./config.js";
import { PgAccountStore } from "./db/account-store.js";
import { PgBlockStore } from "./db/block-store.js";
import { PgReportStore } from "./db/report-store.js";
import { createTestDatabase, TEST_DATABASE_TIMEOUT_MS, type TestDatabase } from "./db/testing.js";
import { InMemoryReportStore, type NewReport, type ReportStore } from "./reports.js";

// The cleanup job: accounts nobody has signed in to for 12 months (INACTIVE_ACCOUNT_MONTHS) are
// deleted every hour, by the same code as delete_account. Every test runs with the in-memory
// stores and with the PostgreSQL stores (PGlite). The clock is fixed.

/** "Now" in every test. Twelve months before it is 2025-11-30. */
const NOW = new Date("2026-11-30T03:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
}, TEST_DATABASE_TIMEOUT_MS);
afterAll(async () => {
  await database.close();
});

describe("the period", () => {
  it("is 12 months by default, and INACTIVE_ACCOUNT_MONTHS changes it", () => {
    expect(DEFAULT_INACTIVE_ACCOUNT_MONTHS).toBe(12);
    expect(loadConfig({}).inactiveAccountMonths).toBe(12);
    expect(loadConfig({ INACTIVE_ACCOUNT_MONTHS: "6" }).inactiveAccountMonths).toBe(6);
    expect(loadConfig({ INACTIVE_ACCOUNT_MONTHS: " 24 " }).inactiveAccountMonths).toBe(24);
  });

  it.each(["0", "-1", "121", "1.5", "a year", ""])("refuses INACTIVE_ACCOUNT_MONTHS=%j", (value) => {
    if (value === "") {
      // Empty means "not set": the default.
      expect(loadConfig({ INACTIVE_ACCOUNT_MONTHS: value }).inactiveAccountMonths).toBe(12);
      return;
    }
    expect(() => loadConfig({ INACTIVE_ACCOUNT_MONTHS: value })).toThrow("INACTIVE_ACCOUNT_MONTHS");
  });

  it("the job runs with the report retention job, once an hour", () => {
    expect(REPORT_PURGE_INTERVAL_MS).toBe(60 * 60 * 1000);
    expect(inactiveBeforeDay(NOW, DEFAULT_INACTIVE_ACCOUNT_MONTHS)).toBe("2025-11-30");
  });
});

describe.each(["in memory", "PostgreSQL"] as const)("deleting inactive accounts (%s)", (storage) => {
  let app: FastifyInstance;
  let accounts: AccountStore;
  let blocks: BlockStore;
  let reports: ReportStore;
  let logLines: string[];
  let wsUrl: string;
  let sockets: WebSocket[];
  /** How many hourly cleanups have finished. */
  let cleanups = 0;

  async function start(options: AppOptions = {}): Promise<void> {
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
    app = await buildApp({
      accounts,
      blocks,
      reports,
      filter: passThroughFilter,
      logStream: { write: (line) => void logLines.push(line) },
      afterHourlyCleanup: () => void cleanups++,
      ...options,
    });
    await app.listen({ port: 0, host: "127.0.0.1" });
    wsUrl = `ws://127.0.0.1:${(app.server.address() as AddressInfo).port}/v1/ws`;
  }

  beforeEach(async () => {
    // Only the server's hourly timer and its clock are faked: sockets and the database run in real time.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(NOW);
    sockets = [];
    await start();
  });

  afterEach(async () => {
    for (const socket of sockets) socket.terminate();
    await app.close();
    vi.useRealTimers();
  });

  const logs = (): Record<string, unknown>[] => logLines.map((line) => JSON.parse(line) as Record<string, unknown>);

  /** An account as the store would hold it, last seen on `lastSeenAt` (or never). Returns id and token. */
  async function account(lastSeenAt: string | undefined, createdAt = "2024-01-01T00:00:00.000Z") {
    const id = randomUUID();
    const token = randomBytes(32).toString("base64url");
    await accounts.insert({
      id,
      tokenHash: hashToken(token),
      createdAt: new Date(createdAt),
      thanksCount: 0,
      suspended: false,
      ...(lastSeenAt === undefined ? {} : { lastSeenAt }),
    });
    return { id, token };
  }

  /** Lets the hourly job run once, and waits until it has finished (its database work takes real time). */
  async function runHourlyJob(): Promise<void> {
    const before = cleanups;
    await vi.advanceTimersByTimeAsync(REPORT_PURGE_INTERVAL_MS);
    for (let i = 0; cleanups === before; i++) {
      if (i > 1000) throw new Error("the hourly cleanup did not finish");
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  const exists = async (id: string): Promise<boolean> => (await accounts.findById(id)) !== undefined;

  const report = (reported: string, reporter: string, createdAt: number): NewReport => ({
    reportedAccountId: reported,
    reporterAccountId: reporter,
    chatId: randomUUID(),
    reason: "harassment",
    messages: [{ messageId: randomUUID(), from: "reported", text: "evidence" }],
    unverifiedCount: 0,
    hasEvidence: true,
    priority: false,
    createdAt,
  });

  it("deletes accounts last seen more than 12 months ago, and no others", async () => {
    const dayBefore = await account("2025-11-29");
    const longAgo = await account("2024-03-01");
    const exactlyAYear = await account("2025-11-30");
    const recent = await account("2026-11-01");
    const today = await account("2026-11-30");

    await runHourlyJob();

    expect(await exists(dayBefore.id)).toBe(false);
    expect(await exists(longAgo.id)).toBe(false);
    expect(await exists(exactlyAYear.id)).toBe(true);
    expect(await exists(recent.id)).toBe(true);
    expect(await exists(today.id)).toBe(true);
  });

  it("an account that never signed in is judged by the day it was created", async () => {
    const abandoned = await account(undefined, "2025-11-29T12:00:00.000Z");
    const createdAYearAgo = await account(undefined, "2025-11-30T00:00:00.000Z");
    const fresh = await account(undefined, "2026-11-29T12:00:00.000Z");

    await runHourlyJob();

    expect(await exists(abandoned.id)).toBe(false);
    expect(await exists(createdAYearAgo.id)).toBe(true);
    expect(await exists(fresh.id)).toBe(true);
  });

  it("the day an account turns inactive: kept the day before, deleted on the day", async () => {
    const lastSeen = await account("2025-12-15");

    // 2026-12-15: exactly twelve months. Seen ON the cutoff day is not "before" it.
    vi.setSystemTime(new Date("2026-12-15T03:00:00.000Z"));
    await runHourlyJob();
    expect(await exists(lastSeen.id)).toBe(true);

    vi.setSystemTime(new Date("2026-12-16T02:30:00.000Z"));
    await runHourlyJob();
    expect(await exists(lastSeen.id)).toBe(false);
  });

  it("is the same deletion as delete_account: blocks go, reports stay without the id", async () => {
    const gone = await account("2024-06-01");
    const sara = await account("2026-11-20");
    const omar = await account("2026-11-20");
    await blocks.block(gone.id, sara.id);
    await blocks.block(omar.id, gone.id);
    await blocks.block(sara.id, omar.id);
    const recentAbout = await reports.add(report(gone.id, sara.id, NOW.getTime() - 10 * DAY_MS));
    const expiredAbout = await reports.add(report(gone.id, omar.id, NOW.getTime() - 200 * DAY_MS));
    const madeByIt = await reports.add(report(sara.id, gone.id, NOW.getTime() - 200 * DAY_MS));

    await runHourlyJob();

    expect(await exists(gone.id)).toBe(false);
    expect(await exists(sara.id)).toBe(true);
    // Its blocks, in both directions, and nobody else's.
    expect(blocks.isBlocked(gone.id, sara.id)).toBe(false);
    expect(blocks.isBlocked(omar.id, gone.id)).toBe(false);
    expect(blocks.isBlocked(sara.id, omar.id)).toBe(true);
    // A report about it that is younger than 90 days: kept with its evidence, naming no account.
    expect(await reports.get(recentAbout.id)).toMatchObject({
      reportedAccountId: null,
      reporterAccountId: sara.id,
      messages: recentAbout.messages,
    });
    // A report about it that is older than 90 days: gone entirely, in the same hourly run.
    expect(await reports.get(expiredAbout.id)).toBeUndefined();
    // A report it made is about someone else: kept, without the reporter's id (its text expired).
    expect(await reports.get(madeByIt.id)).toMatchObject({
      reportedAccountId: sara.id,
      reporterAccountId: null,
      messages: [],
    });
    expect(await reports.countDistinctReportersWithEvidence(sara.id, 0)).toBe(1);

    if (storage === "PostgreSQL") {
      expect((await database.client.query("SELECT blocker_id, blocked_id FROM blocks")).rows).toEqual([
        { blocker_id: sara.id, blocked_id: omar.id },
      ]);
      for (const table of ["accounts", "blocks", "reports", "report_messages"]) {
        expect(JSON.stringify((await database.client.query(`SELECT * FROM ${table}`)).rows)).not.toContain(gone.id);
      }
    }
  });

  it("the token of a deleted inactive account no longer signs in", async () => {
    const gone = await account("2024-06-01");
    await runHourlyJob();

    const ws = new WebSocket(wsUrl);
    sockets.push(ws);
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    const answer = new Promise((resolve) => ws.once("message", (data) => resolve(JSON.parse(data.toString()))));
    ws.send(JSON.stringify({ type: "auth", token: gone.token }));
    expect(await answer).toEqual({ type: "error", code: "auth_failed" });
  });

  it("signing in saves the account: the date moves to today, and the job leaves it alone", async () => {
    const returning = await account("2024-06-01");

    const ws = new WebSocket(wsUrl);
    sockets.push(ws);
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    const answer = new Promise((resolve) => ws.once("message", (data) => resolve(JSON.parse(data.toString()))));
    ws.send(JSON.stringify({ type: "auth", token: returning.token }));
    expect(await answer).toEqual({ type: "auth_ok", accountId: returning.id });
    expect((await accounts.findById(returning.id))?.lastSeenAt).toBe("2026-11-30");

    await runHourlyJob();
    expect(await exists(returning.id)).toBe(true);
  });

  it("an account that is connected right now is never deleted, whatever its stored date says", async () => {
    const connected = await account("2026-11-30");
    const ws = new WebSocket(wsUrl);
    sockets.push(ws);
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    const messages: any[] = [];
    ws.on("message", (data) => messages.push(JSON.parse(data.toString())));
    const authOk = new Promise((resolve) => ws.once("message", (data) => resolve(JSON.parse(data.toString()))));
    ws.send(JSON.stringify({ type: "auth", token: connected.token }));
    expect(await authOk).toEqual({ type: "auth_ok", accountId: connected.id });

    // The stored date is put far in the past behind the server's back.
    await accounts.markSeen(connected.id, "2020-01-01");
    expect(await accounts.listInactive("2025-11-30", 10)).toEqual([connected.id]);

    await runHourlyJob();

    expect(await exists(connected.id)).toBe(true);
    expect(ws.readyState).toBe(WebSocket.OPEN);
    expect(messages.map((message) => message.type)).not.toContain("account_deleted");
  });

  it("the period is configurable: with 1 month, an account unused for 40 days goes", async () => {
    await app.close();
    await start({ inactiveAccountMonths: 1 });
    const fortyDays = await account("2026-10-21");
    const twentyDays = await account("2026-11-10");
    // One month before 2026-11-30 is 2026-10-30.
    await runHourlyJob();
    expect(await exists(fortyDays.id)).toBe(false);
    expect(await exists(twentyDays.id)).toBe(true);
  });

  it("with the default period the same account stays", async () => {
    const fortyDays = await account("2026-10-21");
    await runHourlyJob();
    expect(await exists(fortyDays.id)).toBe(true);
  });

  it("logs how many were deleted, and never which", async () => {
    const first = await account("2024-06-01");
    const second = await account("2024-07-01");
    await account("2026-11-29");

    await runHourlyJob();

    const summary = logs().filter((entry) => entry["event"] === "inactive_accounts_deleted");
    expect(summary).toHaveLength(1);
    expect(summary[0]?.["accounts"]).toBe(2);
    const each = logs().filter((entry) => entry["event"] === "account_deleted");
    expect(each.map((entry) => entry["by"])).toEqual(["inactivity", "inactivity"]);
    const all = logLines.join("\n");
    expect(all).not.toContain(first.id);
    expect(all).not.toContain(second.id);
    // Nothing to delete: nothing is logged.
    const before = logLines.length;
    await runHourlyJob();
    expect(logs().slice(before).some((entry) => entry["event"] === "inactive_accounts_deleted")).toBe(false);
  });
});

describe("a large backlog of inactive accounts (in memory)", () => {
  it(`is worked off ${INACTIVE_ACCOUNT_BATCH} accounts per hour, the longest-unused first`, async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(NOW);
    const accounts = new InMemoryAccountStore();
    const app = await buildApp({ accounts, filter: passThroughFilter });
    try {
      const total = INACTIVE_ACCOUNT_BATCH + 5;
      for (let i = 0; i < total; i++) {
        await accounts.insert({
          id: randomUUID(),
          tokenHash: hashToken(randomUUID()),
          createdAt: new Date("2023-01-01T00:00:00.000Z"),
          thanksCount: 0,
          suspended: false,
          // The last five were used a little more recently than the rest.
          lastSeenAt: i < INACTIVE_ACCOUNT_BATCH ? "2024-01-01" : "2025-01-01",
        });
      }

      await vi.advanceTimersByTimeAsync(REPORT_PURGE_INTERVAL_MS);
      const left = accounts.snapshot();
      expect(left).toHaveLength(5);
      expect(left.every((account) => account.lastSeenAt === "2025-01-01")).toBe(true);

      await vi.advanceTimersByTimeAsync(REPORT_PURGE_INTERVAL_MS);
      expect(accounts.snapshot()).toEqual([]);
    } finally {
      vi.useRealTimers();
      await app.close();
    }
  });
});
