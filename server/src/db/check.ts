import { getTableName, max, sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { bigint, pgSchema, serial, text } from "drizzle-orm/pg-core";
import { MIGRATIONS_FOLDER, type Database } from "./client.js";
import { storeErrorCode } from "./errors.js";
import { accounts, blocks, reportMessages, reports } from "./schema.js";

// The check the server runs once at startup, before it listens: is the database reachable, are
// all the migrations applied, and may this role do what the stores do? Without it a missing
// table or privilege would only show on the first sign-in, as closed sockets.
//
// PRIVACY: like every database failure, a failed check gives a code only, never a message.

/** Where Drizzle's migrator records the migrations it applied (its default names). */
const appliedMigrations = pgSchema("drizzle").table("__drizzle_migrations", {
  id: serial("id").primaryKey(),
  hash: text("hash").notNull(),
  createdAt: bigint("created_at", { mode: "number" }),
});

/** Exactly the statements the PostgreSQL stores run on each table, no more. */
const PRIVILEGES_USED = [
  [accounts, ["SELECT", "INSERT", "UPDATE", "DELETE"]],
  [blocks, ["SELECT", "INSERT", "DELETE"]],
  [reports, ["SELECT", "INSERT", "UPDATE", "DELETE"]],
  [reportMessages, ["SELECT", "INSERT", "DELETE"]],
] as const;

/**
 * One has_table_privilege call per table and privilege: given a list such as
 * 'SELECT, INSERT', PostgreSQL answers true when ANY of them is held.
 */
const PRIVILEGE_CHECKS = PRIVILEGES_USED.flatMap(([table, rights]) =>
  rights.map((right) => ({ key: `${getTableName(table)}:${right}`, table: getTableName(table), right })),
);

/**
 * The check gives up after this long: an unreachable host must not hang the start. It leaves
 * room for two connection attempts (see client.ts) to a database that is waking up.
 */
export const DATABASE_CHECK_TIMEOUT_MS = 30_000;

export type DatabaseProblem =
  /** No connection: PostgreSQL is not running, the host or port is wrong, or the login failed. */
  | "unreachable"
  /** Tables or migrations are missing: npm run db:migrate has not run on this database. */
  | "not_migrated"
  /** The tables exist, but the role in DATABASE_URL may not use them as the stores do. */
  | "no_permission"
  | "failed";

export type DatabaseCheck = { ok: true } | { ok: false; problem: DatabaseProblem; code: string };

/** Codes of a check that found no tables, or fewer migrations than the code has. */
export const MIGRATIONS_MISSING = "migrations_missing";
/** Code of a check that ran out of time. */
export const CHECK_TIMEOUT = "timeout";

/** The problem a code points to. Exported for tests. */
export function problemOf(code: string): DatabaseProblem {
  if (code === MIGRATIONS_MISSING || code === "42P01" || code === "3F000") return "not_migrated";
  if (code === "42501") return "no_permission";
  // Class 08: connection exception; 28: invalid authorization; 3D000: the database does not
  // exist; 57P03: the server is starting up. System codes: nothing is listening, or no route.
  if (/^(08|28)/.test(code) || code === "3D000" || code === "57P03") return "unreachable";
  if (/^E[A-Z_]+$/.test(code) || code === CHECK_TIMEOUT) return "unreachable";
  return "failed";
}

/** One line for the person starting the server. It never holds DATABASE_URL or any part of it. */
export function describeDatabaseProblem(problem: DatabaseProblem, code: string): string {
  const fix = "then run `npm run db:migrate` in server/ and start the server again";
  switch (problem) {
    case "unreachable":
      return `cannot connect to the database (code ${code}): check that PostgreSQL is running and that DATABASE_URL is right, ${fix}`;
    case "not_migrated":
      return `the database is missing tables or migrations (code ${code}): run \`npm run db:migrate\` in server/ and start the server again`;
    case "no_permission":
      return `the database role in DATABASE_URL may not use the tables (code ${code}): grant it the privileges listed in README.md, ${fix}`;
    case "failed":
      return `the database check failed (code ${code}): ${fix}`;
  }
}

/** The newest migration in the folder, as Drizzle records it (folderMillis). */
function newestMigration(migrationsFolder: string): number {
  return Math.max(0, ...readMigrationFiles({ migrationsFolder }).map((migration) => migration.folderMillis));
}

export async function checkDatabase(
  db: Database,
  options: { migrationsFolder?: string; timeoutMs?: number } = {},
): Promise<DatabaseCheck> {
  const expected = newestMigration(options.migrationsFolder ?? MIGRATIONS_FOLDER);
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<DatabaseCheck>((resolve) => {
    timer = setTimeout(
      () => resolve({ ok: false, problem: "unreachable", code: CHECK_TIMEOUT }),
      options.timeoutMs ?? DATABASE_CHECK_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([runCheck(db, expected), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function runCheck(db: Database, expected: number): Promise<DatabaseCheck> {
  const privileges = Object.fromEntries(
    PRIVILEGE_CHECKS.map(({ key, table, right }) => [
      key,
      sql<boolean>`has_table_privilege(${table}::text, ${right}::text)`,
    ]),
  );
  let row: { latest: number | null; [table: string]: unknown } | undefined;
  try {
    // One query: an aggregate always gives one row. A missing table or schema fails it (42P01,
    // 3F000), and so does a database that cannot be reached.
    [row] = await db.select({ latest: max(appliedMigrations.createdAt), ...privileges }).from(appliedMigrations);
  } catch (err) {
    const code = storeErrorCode(err);
    return { ok: false, problem: problemOf(code), code };
  }
  if (row === undefined || row.latest === null || Number(row.latest) < expected) {
    return { ok: false, problem: "not_migrated", code: MIGRATIONS_MISSING };
  }
  for (const { key } of PRIVILEGE_CHECKS) {
    if (row[key] !== true) return { ok: false, problem: "no_permission", code: "42501" };
  }
  return { ok: true };
}
