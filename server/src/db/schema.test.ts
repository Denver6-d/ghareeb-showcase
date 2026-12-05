import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MIGRATIONS_FOLDER } from "./client.js";
import { databaseErrorCode } from "./errors.js";
import { createTestDatabase, TEST_DATABASE_TIMEOUT_MS, type TestDatabase } from "./testing.js";

// The migrations, applied to an in-memory PostgreSQL (PGlite). No server, no network.

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
}, TEST_DATABASE_TIMEOUT_MS);
afterAll(async () => {
  await database.close();
});
beforeEach(async () => {
  await database.reset();
});

const HASH = "a".repeat(64);
const NOW = "2026-11-28T12:00:00Z";

async function rows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await database.client.query<T>(sql, params)).rows;
}

/** Runs a statement that must fail, and returns its SQLSTATE. */
async function failure(sql: string, params: unknown[] = []): Promise<string> {
  try {
    await database.client.query(sql, params);
  } catch (err) {
    return databaseErrorCode(err);
  }
  return "no error";
}

async function insertAccount(id: string = randomUUID(), tokenHash: string = randomUUID().replaceAll("-", "").repeat(2)) {
  await database.client.query("INSERT INTO accounts (id, token_hash, created_at) VALUES ($1, $2, $3)", [
    id,
    tokenHash,
    NOW,
  ]);
  return id;
}

async function insertReport(reporter: string, reported: string, chatId: string = randomUUID()): Promise<string> {
  const id = randomUUID();
  await database.client.query(
    `INSERT INTO reports (id, reported_account_id, reporter_account_id, chat_id, reason, has_evidence, priority, created_at)
     VALUES ($1, $2, $3, $4, 'harassment', true, false, $5)`,
    [id, reported, reporter, chatId, NOW],
  );
  return id;
}

const UNIQUE_VIOLATION = "23505";
const CHECK_VIOLATION = "23514";
const FOREIGN_KEY_VIOLATION = "23503";

describe("the migrations", () => {
  it("are plain SQL files, listed in the journal", () => {
    const files = readdirSync(MIGRATIONS_FOLDER).filter((name) => name.endsWith(".sql"));
    expect(files).toEqual(["0000_initial.sql", "0001_delete_account.sql"]);
    const sql = readFileSync(join(MIGRATIONS_FOLDER, "0000_initial.sql"), "utf8");
    expect(sql).toContain('CREATE TABLE "accounts"');
    const journal = JSON.parse(readFileSync(join(MIGRATIONS_FOLDER, "meta", "_journal.json"), "utf8")) as {
      entries: { tag: string }[];
    };
    expect(journal.entries.map((entry) => entry.tag)).toEqual(["0000_initial", "0001_delete_account"]);
    // The second migration only changes two columns and their foreign keys: it creates and
    // drops no table, and touches no row.
    const second = readFileSync(join(MIGRATIONS_FOLDER, "0001_delete_account.sql"), "utf8");
    expect(second).not.toMatch(/CREATE TABLE|DROP TABLE|DELETE FROM|^UPDATE /im);
    expect(second.match(/ON DELETE set null/g)).toHaveLength(2);
  });

  it("create exactly four tables: no chats table, no messages table", async () => {
    const tables = await rows<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    expect(tables.map((t) => t.table_name)).toEqual(["accounts", "blocks", "report_messages", "reports"]);
  });

  it("can be applied again without changing anything", async () => {
    await migrate(database.db as Parameters<typeof migrate>[0], { migrationsFolder: MIGRATIONS_FOLDER });
    const applied = await rows<{ count: number }>('SELECT count(*)::int AS count FROM drizzle."__drizzle_migrations"');
    expect(applied[0]?.count).toBe(2);
  });

  it("store no column for a token, an IP address, a gender or a chat kind", async () => {
    const columns = await rows<{ table_name: string; column_name: string }>(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'",
    );
    const names = columns.map((c) => `${c.table_name}.${c.column_name}`);
    expect(names).toContain("accounts.token_hash");
    for (const forbidden of ["token", "ip", "ip_address", "gender", "kind", "role", "name", "email", "phone"]) {
      expect(columns.filter((c) => c.column_name === forbidden), forbidden).toEqual([]);
    }
    // Chat text exists in one column only.
    expect(names.filter((name) => name.endsWith(".text"))).toEqual(["report_messages.text"]);
  });

  it("create the indexes the queries need", async () => {
    const indexes = await rows<{ indexname: string; indexdef: string }>(
      "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname",
    );
    const byName = new Map(indexes.map((index) => [index.indexname, index.indexdef]));
    expect([...byName.keys()]).toEqual([
      "accounts_pkey",
      "accounts_token_hash_unique",
      "blocks_blocked_idx",
      "blocks_pkey",
      "report_messages_pkey",
      "reports_list_idx",
      "reports_pkey",
      "reports_purge_idx",
      "reports_reporter_chat_unique",
      "reports_suspension_idx",
    ]);
    expect(byName.get("reports_list_idx")).toContain("priority DESC");
    expect(byName.get("reports_suspension_idx")).toContain("WHERE has_evidence");
    expect(byName.get("reports_purge_idx")).toContain("WHERE (text_deleted_at IS NULL)");
  });
});

describe("accounts table", () => {
  it("has the columns of an account, with a date (no time) for the last sign-in", async () => {
    const columns = await rows<{ column_name: string; data_type: string; is_nullable: string }>(
      `SELECT column_name, data_type, is_nullable FROM information_schema.columns
       WHERE table_name = 'accounts' ORDER BY ordinal_position`,
    );
    expect(columns).toEqual([
      { column_name: "id", data_type: "uuid", is_nullable: "NO" },
      { column_name: "token_hash", data_type: "character", is_nullable: "NO" },
      { column_name: "created_at", data_type: "timestamp with time zone", is_nullable: "NO" },
      { column_name: "thanks_count", data_type: "integer", is_nullable: "NO" },
      { column_name: "suspended", data_type: "boolean", is_nullable: "NO" },
      { column_name: "suspended_at", data_type: "timestamp with time zone", is_nullable: "YES" },
      { column_name: "last_seen_at", data_type: "date", is_nullable: "YES" },
    ]);
  });

  it("starts an account with 0 thanks, not suspended, never seen", async () => {
    const id = await insertAccount();
    expect(await rows("SELECT thanks_count, suspended, suspended_at, last_seen_at FROM accounts WHERE id = $1", [id])).toEqual([
      { thanks_count: 0, suspended: false, suspended_at: null, last_seen_at: null },
    ]);
  });

  it("accepts only a SHA-256 hash as token_hash: a raw token cannot be stored by mistake", async () => {
    const sql = "INSERT INTO accounts (id, token_hash, created_at) VALUES ($1, $2, $3)";
    // A real token is 43 base64url characters; padded or not, it is refused.
    expect(await failure(sql, [randomUUID(), "pTn8Q-2xKfZ0aBcDeFgHiJkLmNoPqRsTuVwXyZ01234", NOW])).toBe(CHECK_VIOLATION);
    expect(await failure(sql, [randomUUID(), "A".repeat(64), NOW])).toBe(CHECK_VIOLATION);
    expect(await failure(sql, [randomUUID(), "g".repeat(64), NOW])).toBe(CHECK_VIOLATION);
    await insertAccount(randomUUID(), HASH);
  });

  it("refuses two accounts with the same token hash, and a negative thanks count", async () => {
    await insertAccount(randomUUID(), HASH);
    expect(
      await failure("INSERT INTO accounts (id, token_hash, created_at) VALUES ($1, $2, $3)", [randomUUID(), HASH, NOW]),
    ).toBe(UNIQUE_VIOLATION);
    expect(await failure("UPDATE accounts SET thanks_count = -1")).toBe(CHECK_VIOLATION);
  });
});

describe("blocks table", () => {
  it("stores a block once, refuses blocking oneself, and needs real accounts", async () => {
    const a = await insertAccount();
    const b = await insertAccount();
    const sql = "INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ($1, $2, $3)";
    await database.client.query(sql, [a, b, NOW]);
    expect(await failure(sql, [a, b, NOW])).toBe(UNIQUE_VIOLATION);
    // The other direction is a different block.
    await database.client.query(sql, [b, a, NOW]);
    expect(await failure(sql, [a, a, NOW])).toBe(CHECK_VIOLATION);
    expect(await failure(sql, [a, randomUUID(), NOW])).toBe(FOREIGN_KEY_VIOLATION);
  });

  it("deleting an account deletes its blocks, in both directions", async () => {
    const a = await insertAccount();
    const b = await insertAccount();
    await database.client.query("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ($1, $2, $3), ($2, $1, $3)", [a, b, NOW]);
    await database.client.query("DELETE FROM accounts WHERE id = $1", [a]);
    expect(await rows("SELECT * FROM blocks")).toEqual([]);
  });
});

describe("reports and report_messages tables", () => {
  it("allow one report per person per chat, with a known reason and status", async () => {
    const reporter = await insertAccount();
    const reported = await insertAccount();
    const chatId = randomUUID();
    const id = await insertReport(reporter, reported, chatId);
    expect(await rows("SELECT status, unverified_count, text_deleted_at FROM reports WHERE id = $1", [id])).toEqual([
      { status: "open", unverified_count: 0, text_deleted_at: null },
    ]);

    // The same person, the same chat: refused. Another chat, or the other person: fine.
    try {
      await insertReport(reporter, reported, chatId);
      expect.unreachable("a second report of the same chat by the same person was stored");
    } catch (err) {
      expect(databaseErrorCode(err)).toBe(UNIQUE_VIOLATION);
    }
    await insertReport(reporter, reported);
    await insertReport(reported, reporter, chatId);

    expect(await failure("UPDATE reports SET reason = 'because' WHERE id = $1", [id])).toBe(CHECK_VIOLATION);
    expect(await failure("UPDATE reports SET status = 'closed' WHERE id = $1", [id])).toBe(CHECK_VIOLATION);
    expect(await failure("UPDATE reports SET unverified_count = -1 WHERE id = $1", [id])).toBe(CHECK_VIOLATION);
  });

  it("deleting an account keeps the reports, and clears its id in them (ON DELETE SET NULL)", async () => {
    const reporter = await insertAccount();
    const reported = await insertAccount();
    const id = await insertReport(reporter, reported);
    const report = async () =>
      (await rows<{ reported: string | null; reporter: string | null }>(
        "SELECT reported_account_id AS reported, reporter_account_id AS reporter FROM reports WHERE id = $1",
        [id],
      ))[0];

    expect(await failure("DELETE FROM accounts WHERE id = $1", [reported])).toBe("no error");
    expect(await report()).toEqual({ reported: null, reporter });

    expect(await failure("DELETE FROM accounts WHERE id = $1", [reporter])).toBe("no error");
    expect(await report()).toEqual({ reported: null, reporter: null });
  });

  it("a report still cannot name an account that does not exist", async () => {
    const real = await insertAccount();
    try {
      await insertReport(randomUUID(), real);
      expect.unreachable("a report with an unknown reporter was stored");
    } catch (err) {
      expect(databaseErrorCode(err)).toBe(FOREIGN_KEY_VIOLATION);
    }
    try {
      await insertReport(real, randomUUID());
      expect.unreachable("a report about an unknown account was stored");
    } catch (err) {
      expect(databaseErrorCode(err)).toBe(FOREIGN_KEY_VIOLATION);
    }
  });

  it("stores up to 50 messages of up to 1000 characters per report, in order", async () => {
    const report = await insertReport(await insertAccount(), await insertAccount());
    const sql = "INSERT INTO report_messages (report_id, position, message_id, from_side, text) VALUES ($1, $2, $3, $4, $5)";
    await database.client.query(sql, [report, 0, randomUUID(), "reported", "م".repeat(1000)]);
    await database.client.query(sql, [report, 49, randomUUID(), "reporter", "ok"]);

    expect(await failure(sql, [report, 0, randomUUID(), "reported", "again"])).toBe(UNIQUE_VIOLATION);
    expect(await failure(sql, [report, 50, randomUUID(), "reported", "too many"])).toBe(CHECK_VIOLATION);
    expect(await failure(sql, [report, -1, randomUUID(), "reported", "negative"])).toBe(CHECK_VIOLATION);
    expect(await failure(sql, [report, 1, randomUUID(), "admin", "who"])).toBe(CHECK_VIOLATION);
    expect(await failure(sql, [report, 1, randomUUID(), "reported", "م".repeat(1001)])).toBe(CHECK_VIOLATION);
    expect(await failure(sql, [randomUUID(), 0, randomUUID(), "reported", "no report"])).toBe(FOREIGN_KEY_VIOLATION);
  });

  it("deleting the message rows removes the text and keeps the report", async () => {
    const report = await insertReport(await insertAccount(), await insertAccount());
    await database.client.query(
      "INSERT INTO report_messages (report_id, position, message_id, from_side, text) VALUES ($1, 0, $2, 'reported', 'نص مبلّغ عنه')",
      [report, randomUUID()],
    );
    await database.client.query("DELETE FROM report_messages WHERE report_id = $1", [report]);
    await database.client.query("UPDATE reports SET text_deleted_at = $2 WHERE id = $1", [report, NOW]);
    expect(await rows("SELECT count(*)::int AS count FROM report_messages")).toEqual([{ count: 0 }]);
    expect(await rows("SELECT has_evidence, reason FROM reports WHERE id = $1", [report])).toEqual([
      { has_evidence: true, reason: "harassment" },
    ]);
  });
});
