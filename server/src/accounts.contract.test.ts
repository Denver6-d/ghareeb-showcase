import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAccount, hashToken, InMemoryAccountStore, type Account } from "./accounts.js";
import { accountStoreContract } from "./accounts.contract.js";
import { PgAccountStore } from "./db/account-store.js";
import { PgBlockStore } from "./db/block-store.js";
import type { Database } from "./db/client.js";
import { databaseErrorCode, StoreUnavailableError, storeErrorCode } from "./db/errors.js";
import { PgReportStore } from "./db/report-store.js";
import { createTestDatabase, TEST_DATABASE_TIMEOUT_MS, type TestDatabase } from "./db/testing.js";

// The same contract for every implementation of AccountStore. PostgreSQL here is PGlite: an
// in-memory database inside the test process, with the real migrations applied.

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
}, TEST_DATABASE_TIMEOUT_MS);
afterAll(async () => {
  await database.close();
});

accountStoreContract("in memory", () => new InMemoryAccountStore());

accountStoreContract("PostgreSQL", async () => {
  await database.reset();
  return new PgAccountStore(database.db);
});

describe("PgAccountStore: what is in the table", () => {
  let now = new Date("2026-11-28T12:00:00.000Z");
  let store: PgAccountStore;

  const rows = async <T>(sql: string, params: unknown[] = []): Promise<T[]> =>
    (await database.client.query<T>(sql, params)).rows;

  beforeEach(async () => {
    await database.reset();
    now = new Date("2026-11-28T12:00:00.000Z");
    store = new PgAccountStore(database.db, () => now);
  });

  it("stores the hash of the token and never the token", async () => {
    const { accountId, token } = await createAccount(store);
    const stored = await rows<Record<string, unknown>>("SELECT * FROM accounts");
    expect(stored).toHaveLength(1);
    expect(stored[0]?.["id"]).toBe(accountId);
    expect(stored[0]?.["token_hash"]).toBe(hashToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(Object.keys(stored[0] ?? {}).sort()).toEqual(
      ["created_at", "id", "last_seen_at", "suspended", "suspended_at", "thanks_count", "token_hash"].sort(),
    );
  });

  it("records when an account was suspended, keeps the first date, and clears it when lifted", async () => {
    const { accountId } = await createAccount(store);
    const suspendedAt = async () =>
      (await rows<{ at: string | null }>("SELECT suspended_at::text AS at FROM accounts WHERE id = $1", [accountId]))[0]?.at;
    expect(await suspendedAt()).toBeNull();

    await store.setSuspended(accountId, true);
    expect(await suspendedAt()).toBe("2026-11-28 12:00:00+00");

    now = new Date("2026-11-30T08:00:00.000Z");
    await store.setSuspended(accountId, true);
    expect(await suspendedAt()).toBe("2026-11-28 12:00:00+00");

    await store.setSuspended(accountId, false);
    expect(await suspendedAt()).toBeNull();

    await store.setSuspended(accountId, true);
    expect(await suspendedAt()).toBe("2026-11-30 08:00:00+00");
  });

  it("stores the last sign-in as a date with no time, and writes it at most once per day", async () => {
    const { accountId } = await createAccount(store);
    // xmin changes every time the row is written.
    const row = async () =>
      (await rows<{ day: string | null; version: string }>(
        "SELECT last_seen_at::text AS day, xmin::text AS version FROM accounts WHERE id = $1",
        [accountId],
      ))[0];

    await store.markSeen(accountId, "2026-11-28");
    const first = await row();
    expect(first?.day).toBe("2026-11-28");

    await store.markSeen(accountId, "2026-11-28");
    await store.markSeen(accountId, "2026-11-28");
    expect(await row()).toEqual(first);

    await store.markSeen(accountId, "2026-11-29");
    const next = await row();
    expect(next?.day).toBe("2026-11-29");
    expect(next?.version).not.toBe(first?.version);

    // Not a day: ignored, never sent to the database.
    await store.markSeen(accountId, "2026-11-29T10:00:00Z");
    await store.markSeen(accountId, "today");
    expect(await row()).toEqual(next);
  });

  it("delete removes the row, and with it every trace of the id in the other tables", async () => {
    const gone = await createAccount(store);
    const kept = await createAccount(store);
    const other = await createAccount(store);
    const blocks = new PgBlockStore(database.db);
    const reports = new PgReportStore(database.db);
    await blocks.block(gone.accountId, kept.accountId);
    await blocks.block(other.accountId, gone.accountId);
    await blocks.block(kept.accountId, other.accountId);
    const report = (reported: string, reporter: string) =>
      reports.add({
        reportedAccountId: reported,
        reporterAccountId: reporter,
        chatId: randomUUID(),
        reason: "harassment",
        messages: [{ messageId: randomUUID(), from: "reported", text: "evidence" }],
        unverifiedCount: 0,
        hasEvidence: true,
        priority: false,
        createdAt: Date.parse("2026-11-28T12:00:00Z"),
      });
    const aboutGone = await report(gone.accountId, kept.accountId);
    const byGone = await report(kept.accountId, gone.accountId);

    // Only the account row is deleted here: the foreign keys do the rest, in the same statement.
    expect(await store.delete(gone.accountId)).toBe(true);

    expect(await rows("SELECT id FROM accounts ORDER BY id")).toEqual(
      [kept.accountId, other.accountId].sort().map((id) => ({ id })),
    );
    expect(await rows("SELECT blocker_id, blocked_id FROM blocks")).toEqual([
      { blocker_id: kept.accountId, blocked_id: other.accountId },
    ]);
    // Both reports are still there, with their text. Neither names the deleted account.
    expect(
      await rows("SELECT id, reported_account_id, reporter_account_id FROM reports ORDER BY created_at, id"),
    ).toEqual(
      [
        { id: aboutGone.id, reported_account_id: null, reporter_account_id: kept.accountId },
        { id: byGone.id, reported_account_id: kept.accountId, reporter_account_id: null },
      ].sort((a, b) => a.id.localeCompare(b.id)),
    );
    expect(await rows("SELECT count(*)::int AS count FROM report_messages")).toEqual([{ count: 2 }]);
    for (const table of ["accounts", "blocks", "reports", "report_messages"]) {
      expect(JSON.stringify(await rows(`SELECT * FROM ${table}`))).not.toContain(gone.accountId);
    }
  });

  it("listInactive compares dates in the database, with the creation day taken in UTC", async () => {
    const insert = (createdAt: string, lastSeenAt: string | null) =>
      rows<{ id: string }>(
        "INSERT INTO accounts (id, token_hash, created_at, last_seen_at) VALUES ($1, $2, $3, $4) RETURNING id",
        [randomUUID(), hashToken(randomUUID()), createdAt, lastSeenAt],
      ).then((inserted) => inserted[0]?.id as string);
    // Created 2025-11-30 02:00 at +03:00, which is 2025-11-29 23:00 in UTC: before the day.
    const lateEvening = await insert("2025-11-30T02:00:00+03:00", null);
    const sameMoment = await insert("2025-11-30T00:00:00Z", null);
    const seenBefore = await insert("2020-01-01T00:00:00Z", "2025-11-29");
    const seenOnTheDay = await insert("2020-01-01T00:00:00Z", "2025-11-30");

    const listed = await store.listInactive("2025-11-30", 10);
    expect([...listed].sort()).toEqual([lateEvening, seenBefore].sort());
    expect(listed).not.toContain(sameMoment);
    expect(listed).not.toContain(seenOnTheDay);
  });

  it("an account inserted as suspended gets a suspension date", async () => {
    const account: Account = {
      id: randomUUID(),
      tokenHash: hashToken("t"),
      createdAt: new Date("2026-01-01T00:00:00Z"),
      thanksCount: 4,
      suspended: true,
      lastSeenAt: "2026-11-27",
    };
    await store.insert(account);
    expect(await store.findById(account.id)).toEqual(account);
    expect(await rows("SELECT suspended_at::text AS at FROM accounts")).toEqual([{ at: "2026-11-28 12:00:00+00" }]);
  });
});

describe("PgAccountStore: failures carry a code and nothing else", () => {
  beforeEach(async () => {
    await database.reset();
  });

  it("a rejected statement becomes a StoreUnavailableError with the SQLSTATE only", async () => {
    const store = new PgAccountStore(database.db);
    const account: Account = {
      id: randomUUID(),
      tokenHash: hashToken("the same token"),
      createdAt: new Date(),
      thanksCount: 0,
      suspended: false,
    };
    await store.insert(account);

    // The same token hash again: PostgreSQL answers "23505 unique_violation", quoting the hash.
    let thrown: unknown;
    try {
      await store.insert({ ...account, id: randomUUID() });
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(StoreUnavailableError);
    const error = thrown as StoreUnavailableError;
    expect(error.code).toBe("23505");
    expect(storeErrorCode(error)).toBe("23505");
    expect(error.message).toBe("the data store is unavailable");
    expect(error.cause).toBeUndefined();
    // Nothing of the row or the query is in the error, however it is printed.
    const printed = `${String(error)} ${JSON.stringify(error)} ${error.stack ?? ""}`;
    expect(printed).not.toContain(account.tokenHash);
    expect(printed).not.toContain(account.id);
    expect(printed.toLowerCase()).not.toContain("insert into");
  });

  it("every method fails the same way when the database cannot be reached", async () => {
    // A database whose every query fails like a lost connection, with a message full of data.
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
    const store = new PgAccountStore(down);
    const id = randomUUID();
    const calls: (() => Promise<unknown>)[] = [
      () => store.insert({ id, tokenHash: hashToken("t"), createdAt: new Date(), thanksCount: 0, suspended: false }),
      () => store.findByTokenHash(hashToken("t")),
      () => store.findById(id),
      () => store.incrementThanks(id),
      () => store.setSuspended(id, true),
      () => store.markSeen(id, "2026-11-28"),
      () => store.delete(id),
      () => store.listInactive("2025-11-30", 10),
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
      expect(String(thrown)).not.toContain("10.0.0.5");
    }
  });
});

describe("database error codes", () => {
  it("finds the code on the error or on its cause, and returns nothing else", () => {
    const pgError = Object.assign(new Error('duplicate key value: Key (token_hash)=(abc) already exists'), {
      code: "23505",
      detail: "Key (token_hash)=(abc) already exists.",
    });
    expect(databaseErrorCode(pgError)).toBe("23505");
    // Drizzle wraps the driver's error and puts the query and its parameters in the message.
    const wrapped = new Error("Failed query: insert into accounts ... params: abc", { cause: pgError });
    expect(databaseErrorCode(wrapped)).toBe("23505");
    expect(databaseErrorCode(Object.assign(new Error("x"), { code: "ECONNREFUSED" }))).toBe("ECONNREFUSED");
  });

  it("is 'unknown' when there is no usable code", () => {
    expect(databaseErrorCode(new Error("no code here"))).toBe("unknown");
    expect(databaseErrorCode("a string")).toBe("unknown");
    expect(databaseErrorCode(undefined)).toBe("unknown");
    expect(databaseErrorCode({ code: 42 })).toBe("unknown");
    // A "code" that is really a sentence is not passed on.
    expect(databaseErrorCode({ code: "Key (token_hash)=(abc) already exists" })).toBe("unknown");
    expect(storeErrorCode(new Error("anything"))).toBe("unknown");
  });
});
