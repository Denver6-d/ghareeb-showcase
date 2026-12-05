import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createAccount } from "../accounts.js";
import { PgAccountStore } from "./account-store.js";
import { PgBlockStore } from "./block-store.js";
import { MIGRATIONS_FOLDER, type Database } from "./client.js";
import { PgReportStore } from "./report-store.js";
import * as schema from "./schema.js";

// FOR TESTS ONLY. PGlite is PostgreSQL compiled to WebAssembly: it runs inside the test
// process, in memory, with no install, no server and no network. It is a development
// dependency and the server never imports this file.
//
// Starting an empty PGlite takes several seconds (it initializes a whole database cluster).
// So the first test run saves a migrated, empty database as a file, and later runs load that
// file in about a second. The file lives in node_modules/.cache (never committed) and is named
// after a hash of the migrations and the PGlite version, so any change makes a new one.

export interface TestDatabase {
  readonly db: Database;
  /** The PGlite instance, for raw SQL in tests. */
  readonly client: PGlite;
  /** Empties every table. Call it between tests. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

/**
 * The time limit for createTestDatabase in a beforeAll hook. Alone it takes about a second, but
 * every test file loads its own PGlite, and when they all start at once they slow each other
 * down past vitest's default 10 seconds.
 */
export const TEST_DATABASE_TIMEOUT_MS = 60_000;

const CACHE_FOLDER = fileURLToPath(new URL("../../node_modules/.cache/ghareeb-pglite", import.meta.url));
const PGLITE_PACKAGE = fileURLToPath(
  new URL("../../node_modules/@electric-sql/pglite/package.json", import.meta.url),
);

/** Changes whenever a migration file or the PGlite version changes. */
function snapshotKey(): string {
  const hash = createHash("sha256");
  hash.update(String((JSON.parse(readFileSync(PGLITE_PACKAGE, "utf8")) as { version: string }).version));
  for (const name of readdirSync(MIGRATIONS_FOLDER, { recursive: true, encoding: "utf8" }).sort()) {
    const path = join(MIGRATIONS_FOLDER, name);
    if (!name.endsWith(".sql") && !name.endsWith(".json")) continue;
    hash.update(name).update(readFileSync(path));
  }
  return hash.digest("hex").slice(0, 32);
}

/** Starts an empty PGlite, applies the migrations and saves the result for the next run. */
async function buildAndSave(snapshotPath: string): Promise<PGlite> {
  const client = new PGlite();
  await migrate(drizzle({ client, schema }), { migrationsFolder: MIGRATIONS_FOLDER });
  try {
    const dump = await client.dumpDataDir("gzip");
    mkdirSync(CACHE_FOLDER, { recursive: true });
    // Old snapshots belong to migrations that no longer exist.
    for (const name of readdirSync(CACHE_FOLDER)) {
      if (name.endsWith(".tar.gz")) rmSync(join(CACHE_FOLDER, name), { force: true });
    }
    // Written under another name first, so a test file running in parallel never reads half a file.
    const temporary = `${snapshotPath}.${process.pid}.tmp`;
    writeFileSync(temporary, Buffer.from(await dump.arrayBuffer()));
    renameSync(temporary, snapshotPath);
  } catch {
    // The cache is only a speed-up: without it the next run simply builds the database again.
  }
  return client;
}

/**
 * The saved snapshot as PGlite should load it: already decompressed, and marked as a plain tar.
 *
 * Why not hand PGlite the .tar.gz as it is: PGlite then decompresses it itself with a
 * DecompressionStream, one chunk and one `await` at a time, and the work is done on another
 * thread. The snapshot is 41 MB decompressed, so that is hundreds of hand-offs between two
 * threads. On an idle machine nobody notices (2.4 s). When every CPU core is busy, each
 * hand-off waits for its turn: one database start was measured at 30 s, and six test files
 * starting together at 51 to 62 s, past TEST_DATABASE_TIMEOUT_MS. Decompressed here in one
 * synchronous call, the same start takes 4 s under the same load (1.9 s idle).
 */
function unpackSnapshot(compressed: Buffer): Blob {
  return new Blob([gunzipSync(compressed)], { type: "application/x-tar" });
}

const TABLES = "accounts, blocks, reports, report_messages";

/**
 * Runs every store operation once, then empties the tables.
 *
 * Why: in a new PGlite the first statement of each kind is many times slower than the next one
 * of the same kind. Measured on an idle machine: the first account insert 60 ms and then 8 ms,
 * the first sign-in queries 62 ms and then 13 ms. With every test file starting at once on a
 * busy machine the first account took over a second, and the first test of a file, which paid
 * all of these, came within a second of its 5-second limit. A plain SELECT does not help: each
 * kind of statement has to run once. So it is done here, as part of starting the database
 * (createTestDatabase runs in beforeAll, with TEST_DATABASE_TIMEOUT_MS), and not in a test.
 */
async function warmUp(db: Database, client: PGlite): Promise<void> {
  const accounts = new PgAccountStore(db);
  const blocks = new PgBlockStore(db);
  const reports = new PgReportStore(db);
  const now = Date.now();

  const reported = await createAccount(accounts);
  const reporter = await createAccount(accounts);
  await accounts.findByTokenHash("0".repeat(64));
  await accounts.findById(reported.accountId);
  await accounts.markSeen(reported.accountId, "2000-01-01");
  await accounts.incrementThanks(reported.accountId);
  await accounts.setSuspended(reported.accountId, true);

  await blocks.load(reporter.accountId);
  await blocks.block(reporter.accountId, reported.accountId);

  const report = await reports.add({
    reportedAccountId: reported.accountId,
    reporterAccountId: reporter.accountId,
    chatId: randomUUID(),
    reason: "other",
    messages: [{ messageId: randomUUID(), from: "reported", text: "warm-up" }],
    unverifiedCount: 0,
    hasEvidence: true,
    priority: false,
    createdAt: now,
  });
  await reports.get(report.id);
  await reports.list("open");
  await reports.setStatus(report.id, "dismissed");
  await reports.hasReport(reporter.accountId, report.chatId);
  await reports.countDistinctReportersWithEvidence(reported.accountId, 0);
  await reports.countReportsByReporterAfter(reporter.accountId, 0);
  await reports.deleteTextBefore(now + 1, now + 1);

  await client.exec(`TRUNCATE ${TABLES}`);
}

/**
 * A fresh in-memory database with every migration applied, empty, and already used once
 * (see warmUp). Create one per test file.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const snapshotPath = join(CACHE_FOLDER, `${snapshotKey()}.tar.gz`);
  let client: PGlite;
  if (existsSync(snapshotPath)) {
    client = new PGlite({ loadDataDir: unpackSnapshot(readFileSync(snapshotPath)) });
    await client.waitReady;
  } else {
    client = await buildAndSave(snapshotPath);
  }
  const db: Database = drizzle({ client, schema });
  await warmUp(db, client);
  return {
    db,
    client,
    reset: async () => {
      await client.exec(`TRUNCATE ${TABLES}`);
    },
    close: () => client.close(),
  };
}
