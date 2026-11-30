import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkDatabase, describeDatabaseProblem, problemOf } from "./check.js";
import type { Database } from "./client.js";
import { openStorage } from "./storage.js";
import { createTestDatabase, TEST_DATABASE_TIMEOUT_MS, type TestDatabase } from "./testing.js";

// The startup check, on PGlite with the real migrations, and on databases that are down,
// behind, or used by a role without the privileges.

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
}, TEST_DATABASE_TIMEOUT_MS);
afterAll(async () => {
  await database.close();
});

const exec = (sql: string): Promise<unknown> => database.client.exec(sql);

describe("checkDatabase", () => {
  it("passes on a database with every migration applied", async () => {
    expect(await checkDatabase(database.db)).toEqual({ ok: true });
  });

  it("fails when the migrations were never applied (no migrations table)", async () => {
    await exec("ALTER TABLE drizzle.__drizzle_migrations RENAME TO hidden");
    try {
      expect(await checkDatabase(database.db)).toEqual({ ok: false, problem: "not_migrated", code: "42P01" });
    } finally {
      await exec("ALTER TABLE drizzle.hidden RENAME TO __drizzle_migrations");
    }
  });

  it("fails when the database is behind the newest migration in the code", async () => {
    await exec("UPDATE drizzle.__drizzle_migrations SET created_at = created_at - 1");
    try {
      expect(await checkDatabase(database.db)).toEqual({
        ok: false,
        problem: "not_migrated",
        code: "migrations_missing",
      });
    } finally {
      await exec("UPDATE drizzle.__drizzle_migrations SET created_at = created_at + 1");
    }
  });

  it("fails when a table is missing although the migrations table says otherwise", async () => {
    await exec("ALTER TABLE report_messages RENAME TO hidden_messages");
    try {
      expect(await checkDatabase(database.db)).toEqual({ ok: false, problem: "not_migrated", code: "42P01" });
    } finally {
      await exec("ALTER TABLE hidden_messages RENAME TO report_messages");
    }
  });

  describe("with a role of its own", () => {
    beforeAll(async () => {
      await exec(`
        CREATE ROLE ghareeb_check_test;
        GRANT USAGE ON SCHEMA drizzle TO ghareeb_check_test;
        GRANT SELECT ON drizzle.__drizzle_migrations TO ghareeb_check_test;
      `);
    });
    const asRole = async <T>(run: () => Promise<T>): Promise<T> => {
      await exec("SET ROLE ghareeb_check_test");
      try {
        return await run();
      } finally {
        await exec("RESET ROLE");
      }
    };

    it("fails when the role may only read the tables", async () => {
      await exec("GRANT SELECT ON accounts, blocks, reports, report_messages TO ghareeb_check_test");
      expect(await asRole(() => checkDatabase(database.db))).toEqual({
        ok: false,
        problem: "no_permission",
        code: "42501",
      });
    });

    it("passes with exactly the privileges the stores use, and nothing more", async () => {
      await exec(`
        GRANT SELECT, INSERT, UPDATE, DELETE ON accounts TO ghareeb_check_test;
        GRANT SELECT, INSERT, DELETE ON blocks TO ghareeb_check_test;
        GRANT SELECT, INSERT, UPDATE, DELETE ON reports TO ghareeb_check_test;
        GRANT SELECT, INSERT, DELETE ON report_messages TO ghareeb_check_test;
      `);
      expect(await asRole(() => checkDatabase(database.db))).toEqual({ ok: true });
    });

    it("fails when the role may not read the migrations table", async () => {
      await exec("REVOKE SELECT ON drizzle.__drizzle_migrations FROM ghareeb_check_test");
      expect(await asRole(() => checkDatabase(database.db))).toEqual({
        ok: false,
        problem: "no_permission",
        code: "42501",
      });
    });
  });

  it("fails with the connection code when the database is down", async () => {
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
    const result = await checkDatabase(down);
    expect(result).toEqual({ ok: false, problem: "unreachable", code: "ECONNREFUSED" });
    expect(JSON.stringify(result)).not.toContain("hunter2");
  });

  it("gives up after its time limit when the database never answers", async () => {
    const silent = new Proxy({}, { get: () => () => ({ from: () => new Promise(() => {}) }) }) as unknown as Database;
    expect(await checkDatabase(silent, { timeoutMs: 50 })).toEqual({
      ok: false,
      problem: "unreachable",
      code: "timeout",
    });
  });
});

describe("problemOf and describeDatabaseProblem", () => {
  it.each([
    ["42P01", "not_migrated"],
    ["3F000", "not_migrated"],
    ["migrations_missing", "not_migrated"],
    ["42501", "no_permission"],
    ["28P01", "unreachable"],
    ["3D000", "unreachable"],
    ["08006", "unreachable"],
    ["57P03", "unreachable"],
    ["ECONNREFUSED", "unreachable"],
    ["ENOTFOUND", "unreachable"],
    ["timeout", "unreachable"],
    ["unknown", "failed"],
    ["XX000", "failed"],
  ] as const)("%s → %s", (code, problem) => {
    expect(problemOf(code)).toBe(problem);
  });

  it("every message gives the code and tells to run npm run db:migrate", () => {
    for (const problem of ["unreachable", "not_migrated", "no_permission", "failed"] as const) {
      const message = describeDatabaseProblem(problem, "XX000");
      expect(message).toContain("code XX000");
      expect(message).toContain("npm run db:migrate");
    }
  });
});

describe("openStorage", () => {
  it("without DATABASE_URL: memory, and nothing to check", async () => {
    const storage = openStorage({ url: undefined });
    expect(storage.kind).toBe("memory");
    expect(storage.stores).toEqual({});
    expect(await storage.check()).toEqual({ ok: true });
    await storage.close();
  });

  it("with DATABASE_URL: the PostgreSQL stores, through a real pool; a refused connection is a code only", async () => {
    // Port 1 on this machine: nothing listens, so the connection is refused at once.
    const storage = openStorage({ url: "postgres://ghareeb_app:secret-password@127.0.0.1:1/ghareeb" });
    expect(storage.kind).toBe("postgres");
    expect(Object.keys(storage.stores).sort()).toEqual(["accounts", "blocks", "reports"]);
    const result = await storage.check();
    expect(result).toEqual({ ok: false, problem: "unreachable", code: "ECONNREFUSED" });
    expect(JSON.stringify(result)).not.toContain("secret-password");
    await storage.close();
  }, 15_000);
});
