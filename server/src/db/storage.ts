import type { FastifyInstance } from "fastify";
import type { AccountStore } from "../accounts.js";
import type { BlockStore } from "../blocks.js";
import type { ReportStore } from "../reports.js";
import { PgAccountStore } from "./account-store.js";
import { PgBlockStore } from "./block-store.js";
import { checkDatabase, type DatabaseCheck } from "./check.js";
import { connectDatabase, type DatabaseHooks } from "./client.js";
import type { DatabaseConfig } from "./config.js";
import { storeErrorCode } from "./errors.js";
import { PgReportStore } from "./report-store.js";

// Where the server keeps accounts, blocks and reports: PostgreSQL when DATABASE_URL is set,
// otherwise memory (development only; config.ts refuses that in production).

export interface Storage {
  readonly kind: "postgres" | "memory";
  /** For buildApp. Empty in memory: buildApp then makes its in-memory stores. */
  readonly stores: { accounts?: AccountStore; blocks?: BlockStore; reports?: ReportStore };
  /** The startup check (see check.ts). Always ok in memory. */
  check(): Promise<DatabaseCheck>;
  /** Closes the connection pool. Call it after the server stopped using the stores. */
  close(): Promise<void>;
}

/** What openStorage gives: the storage, and its migrations for the start of the server. */
export interface OpenedStorage extends Storage {
  /** Applies the migrations that have not run yet. Nothing to do in memory. */
  migrate(): Promise<void>;
}

/**
 * Opens the storage the config asks for. Nothing connects yet: the first query does.
 * The hooks get error codes only. PRIVACY: the URL is never logged.
 */
export function openStorage(config: DatabaseConfig, hooks: DatabaseHooks = {}): OpenedStorage {
  if (config.url === undefined) {
    return {
      kind: "memory",
      stores: {},
      migrate: async () => {},
      check: async () => ({ ok: true }),
      close: async () => {},
    };
  }
  const connection = connectDatabase(config.url, hooks);
  return {
    kind: "postgres",
    stores: {
      accounts: new PgAccountStore(connection.db),
      blocks: new PgBlockStore(connection.db),
      reports: new PgReportStore(connection.db),
    },
    migrate: () => connection.migrate(),
    check: () => checkDatabase(connection.db),
    close: () => connection.close(),
  };
}

export type StorageReady =
  | { ok: true }
  /** `stage` says what failed; `code` is the database error code, the only detail there is. */
  | { ok: false; stage: "migrate"; code: string }
  | { ok: false; stage: "check"; check: Extract<DatabaseCheck, { ok: false }> };

/**
 * Gets the database ready before the server listens.
 *
 * In production the migrations are applied here, at every start: the host (Render's free
 * plan) has no step that runs before a deploy. Applying them is safe to repeat; only the
 * missing ones run. In development nothing is migrated by itself: `npm run db:migrate` does it.
 * Then the startup check runs in both cases.
 */
export async function prepareStorage(storage: OpenedStorage, options: { production: boolean }): Promise<StorageReady> {
  if (storage.kind === "memory") return { ok: true };
  if (options.production) {
    try {
      await storage.migrate();
    } catch (err) {
      return { ok: false, stage: "migrate", code: storeErrorCode(err) };
    }
  }
  const check = await storage.check();
  return check.ok ? { ok: true } : { ok: false, stage: "check", check };
}

/**
 * Stops the server in order: app.close() closes every WebSocket and stops the hourly jobs, and
 * only then is the pool closed, so no store call is cut off halfway. Failures are logged (a
 * code or an error name only) and do not stop the rest.
 */
export async function closeServer(app: FastifyInstance, storage: Storage): Promise<void> {
  try {
    await app.close();
  } catch (err) {
    app.log.error({ event: "close_failed", errorName: err instanceof Error ? err.name : "unknown" });
  }
  try {
    await storage.close();
  } catch (err) {
    app.log.error({ event: "database_error", operation: "close", code: storeErrorCode(err) });
  }
}
