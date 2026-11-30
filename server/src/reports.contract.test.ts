import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAccount } from "./accounts.js";
import { PgAccountStore } from "./db/account-store.js";
import type { Database } from "./db/client.js";
import { StoreUnavailableError } from "./db/errors.js";
import { PgReportStore } from "./db/report-store.js";
import { createTestDatabase, TEST_DATABASE_TIMEOUT_MS, type TestDatabase } from "./db/testing.js";
import { reportStoreContract } from "./reports.contract.js";
import { InMemoryReportStore, type NewReport } from "./reports.js";

// The same contract for every implementation of ReportStore. PostgreSQL here is PGlite: an
// in-memory database inside the test process, with the real migrations applied.

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
}, TEST_DATABASE_TIMEOUT_MS);
afterAll(async () => {
  await database.close();
});

reportStoreContract("in memory", async () => ({
  store: new InMemoryReportStore(),
  newAccount: async () => randomUUID(),
}));

reportStoreContract("PostgreSQL", async () => {
  await database.reset();
  const accounts = new PgAccountStore(database.db);
  return {
    store: new PgReportStore(database.db),
    newAccount: async () => (await createAccount(accounts)).accountId,
  };
});

describe("PgReportStore: what is in the tables", () => {
  const rows = async <T>(sql: string, params: unknown[] = []): Promise<T[]> =>
    (await database.client.query<T>(sql, params)).rows;

  let reporter: string;
  let reported: string;
  const TEXT = "نص سري مبلّغ عنه";

  beforeEach(async () => {
    await database.reset();
    const accounts = new PgAccountStore(database.db);
    reporter = (await createAccount(accounts)).accountId;
    reported = (await createAccount(accounts)).accountId;
  });

  const newReport = (createdAt: number): NewReport => ({
    reportedAccountId: reported,
    reporterAccountId: reporter,
    chatId: randomUUID(),
    reason: "harassment",
    messages: [
      { messageId: randomUUID(), from: "reported", text: TEXT },
      { messageId: randomUUID(), from: "reporter", text: "ردّي" },
    ],
    unverifiedCount: 0,
    hasEvidence: true,
    priority: false,
    createdAt,
  });

  it("the text is only in report_messages, one row per message, in order", async () => {
    const report = await new PgReportStore(database.db).add(newReport(Date.parse("2026-11-28T12:00:00Z")));
    expect(await rows("SELECT position, from_side, text FROM report_messages ORDER BY position")).toEqual([
      { position: 0, from_side: "reported", text: TEXT },
      { position: 1, from_side: "reporter", text: "ردّي" },
    ]);
    const reportRow = await rows<Record<string, unknown>>("SELECT * FROM reports WHERE id = $1", [report.id]);
    expect(JSON.stringify(reportRow)).not.toContain(TEXT);
  });

  it("the retention job deletes the message rows and keeps the report row, with fixed dates", async () => {
    const store = new PgReportStore(database.db);
    const old = await store.add(newReport(Date.parse("2026-08-01T00:00:00Z")));
    const recent = await store.add(newReport(Date.parse("2026-11-01T00:00:00Z")));
    const now = Date.parse("2026-11-28T03:00:00Z");

    expect(await store.deleteTextBefore(now - 90 * 24 * 60 * 60 * 1000, now)).toBe(1);

    expect(await rows("SELECT report_id FROM report_messages GROUP BY report_id")).toEqual([{ report_id: recent.id }]);
    expect(
      await rows("SELECT id, text_deleted_at::text AS deleted FROM reports ORDER BY created_at"),
    ).toEqual([
      { id: old.id, deleted: "2026-11-28 03:00:00+00" },
      { id: recent.id, deleted: null },
    ]);
    // The old text is nowhere in the database any more.
    const everything = await rows("SELECT * FROM report_messages");
    expect(JSON.stringify(everything).split(TEXT)).toHaveLength(2);
  });

  it("forgetAccount sets the id to NULL in both columns, and deletes no row", async () => {
    const store = new PgReportStore(database.db);
    const about = await store.add(newReport(Date.parse("2026-11-28T12:00:00Z")));
    const by = await store.add({
      ...newReport(Date.parse("2026-11-28T12:00:01Z")),
      reportedAccountId: reporter,
      reporterAccountId: reported,
    });

    await store.forgetAccount(reported);

    expect(await rows("SELECT id, reported_account_id, reporter_account_id FROM reports ORDER BY created_at")).toEqual([
      { id: about.id, reported_account_id: null, reporter_account_id: reporter },
      { id: by.id, reported_account_id: reporter, reporter_account_id: null },
    ]);
    expect(await rows("SELECT count(*)::int AS count FROM report_messages")).toEqual([{ count: 4 }]);
    expect(JSON.stringify(await rows("SELECT * FROM reports"))).not.toContain(reported);
    // The account row is not this store's business.
    expect(await rows("SELECT count(*)::int AS count FROM accounts")).toEqual([{ count: 2 }]);
  });

  it("the retention job deletes the row of a report about a deleted account, with its messages", async () => {
    const store = new PgReportStore(database.db);
    const old = await store.add(newReport(Date.parse("2026-08-01T00:00:00Z")));
    const recent = await store.add(newReport(Date.parse("2026-11-01T00:00:00Z")));
    await new PgAccountStore(database.db).delete(reported);
    const now = Date.parse("2026-11-28T03:00:00Z");

    expect(await store.deleteTextBefore(now - 90 * 24 * 60 * 60 * 1000, now)).toBe(1);

    expect(await rows("SELECT id FROM reports")).toEqual([{ id: recent.id }]);
    expect(await rows("SELECT DISTINCT report_id FROM report_messages")).toEqual([{ report_id: recent.id }]);
    expect(await store.get(old.id)).toBeUndefined();
  });

  it("a report is saved with its messages, or not at all", async () => {
    const store = new PgReportStore(database.db);
    const broken = newReport(Date.now());
    // A message id that is not a uuid makes the second insert fail inside the transaction.
    const bad: NewReport = { ...broken, messages: [{ messageId: "not-a-uuid", from: "reported", text: TEXT }] };
    await expect(store.add(bad)).rejects.toBeInstanceOf(StoreUnavailableError);
    expect(await rows("SELECT count(*)::int AS count FROM reports")).toEqual([{ count: 0 }]);
    expect(await rows("SELECT count(*)::int AS count FROM report_messages")).toEqual([{ count: 0 }]);
  });

  it("a failed statement carries the SQLSTATE only: no reported text, no ids", async () => {
    const store = new PgReportStore(database.db);
    const report = newReport(Date.now());
    await store.add(report);
    let thrown: unknown;
    try {
      // The same reporter and chat again: unique violation.
      await store.add(report);
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(StoreUnavailableError);
    expect((thrown as StoreUnavailableError).code).toBe("23505");
    const printed = `${String(thrown)} ${JSON.stringify(thrown)} ${(thrown as Error).stack ?? ""}`;
    expect(printed).not.toContain(TEXT);
    expect(printed).not.toContain(report.chatId);
    expect((thrown as Error).cause).toBeUndefined();
  });
});

describe("PgReportStore: every method fails with the code only when the database is down", () => {
  it("rejects with StoreUnavailableError and the connection code", async () => {
    const down = new Proxy(
      {},
      {
        get: () => () => {
          throw Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432 password "hunter2"'), {
            code: "ECONNREFUSED",
          });
        },
      },
    ) as unknown as Database;
    const store = new PgReportStore(down);
    const id = randomUUID();
    const calls: (() => Promise<unknown>)[] = [
      () =>
        store.add({
          reportedAccountId: id,
          reporterAccountId: randomUUID(),
          chatId: randomUUID(),
          reason: "spam",
          messages: [],
          unverifiedCount: 0,
          hasEvidence: false,
          priority: false,
          createdAt: 0,
        }),
      () => store.get(id),
      () => store.list(),
      () => store.setStatus(id, "dismissed"),
      () => store.hasReport(id, id),
      () => store.countDistinctReportersWithEvidence(id, 0),
      () => store.countReportsByReporterAfter(id, 0),
      () => store.deleteTextBefore(0, 0),
      () => store.forgetAccount(id),
    ];
    for (const call of calls) {
      let thrown: unknown;
      try {
        await call();
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(StoreUnavailableError);
      expect((thrown as StoreUnavailableError).code).toBe("ECONNREFUSED");
      expect(String(thrown)).not.toContain("hunter2");
    }
  });
});
