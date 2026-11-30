import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import pg from "pg";
import { databaseErrorCode } from "./errors.js";
import * as schema from "./schema.js";

/**
 * The database as the stores see it. The real server (node-postgres) and the tests (PGlite,
 * see testing.ts) both give this type, so the same store classes run on both.
 */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * The SQL migrations generated from schema.ts (npm run db:generate). The folder is server/drizzle
 * both for src/db/client.ts (tsx) and for the compiled dist/db/client.js: two levels up.
 */
export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** There is no query per chat message, so a small pool is enough. */
const POOL_SIZE = 10;

/**
 * A new connection that is not up after this long fails. node-postgres waits forever by
 * default, so an unreachable host would hang every sign-in instead of closing it with 1013.
 * Ten seconds, because a hosted database that went to sleep (Neon, after 5 idle minutes) wakes
 * up on the first connection, usually in under a second and sometimes in a few.
 */
export const CONNECT_TIMEOUT_MS = 10_000;

/**
 * A connection nobody used for this long is closed. A sleeping database drops its connections;
 * with a short idle time the pool is already empty by then, so the next query opens a new
 * connection (which wakes the database) instead of finding a dead one.
 */
const IDLE_TIMEOUT_MS = 10_000;

/** The pause before the one retry of a connection that could not be opened. */
const CONNECT_RETRY_DELAY_MS = 250;

export interface DatabaseHooks {
  /**
   * An idle connection failed: the database restarted, went to sleep or the network dropped.
   * The pool has already thrown the connection away. Gets the error code only.
   */
  onIdleError?: (code: string) => void;
  /** A connection could not be opened and is being tried once more. Gets the error code only. */
  onConnectRetry?: (code: string) => void;
  /** For tests: the pause before the retry. */
  connectRetryDelayMs?: number;
}

export interface DatabaseConnection {
  readonly db: Database;
  /** Applies the migrations that have not run yet. Safe to call at every start. */
  migrate(): Promise<void>;
  close(): Promise<void>;
}

/**
 * The pool settings for a connection URL.
 *
 * TLS: a URL with sslmode=require (what Neon gives), prefer or verify-ca is used as
 * sslmode=verify-full: encrypted, and the server's certificate and host name are checked
 * against the system's root certificates. That is what node-postgres 8 does with these modes
 * anyway, but it prints a warning, and its next major version will stop checking the
 * certificate for "require". Writing verify-full here keeps the check either way.
 * A URL without sslmode (a local PostgreSQL) connects without TLS.
 */
export function poolConfig(url: string): pg.PoolConfig {
  return {
    connectionString: url.replace(/([?&]sslmode=)(?:require|prefer|verify-ca)(?=&|$)/, "$1verify-full"),
    max: POOL_SIZE,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
  };
}

/** A failed connection attempt is not tried again when the server itself answered "no". */
function isFinalConnectError(code: string): boolean {
  // Class 28: wrong user or password. 3D000: the database does not exist.
  return code.startsWith("28") || code === "3D000";
}

type ConnectCallback = (
  err: Error | undefined,
  client: pg.PoolClient | undefined,
  done: (release?: unknown) => void,
) => void;

/**
 * A pool that tries once more when a connection cannot be OPENED. Nothing was sent to the
 * database at that point, so trying again can never run a statement twice. A statement that
 * fails on an open connection is not retried here: it may have run. That failure reaches the
 * call site, which closes the socket with 1013, and the app reconnects.
 */
class RetryingPool extends pg.Pool {
  private readonly hooks: DatabaseHooks;

  constructor(config: pg.PoolConfig, hooks: DatabaseHooks) {
    super(config);
    this.hooks = hooks;
  }

  // Both forms go through here: pool.query() calls connect(callback), a transaction awaits connect().
  override connect(): Promise<pg.PoolClient>;
  override connect(callback: ConnectCallback): void;
  override connect(callback?: ConnectCallback): Promise<pg.PoolClient> | void {
    const opened = this.connectWithRetry();
    if (callback === undefined) return opened;
    opened.then(
      (client) => callback(undefined, client, (release) => client.release(release as Error | boolean | undefined)),
      (err: unknown) => callback(err as Error, undefined, () => {}),
    );
  }

  private async connectWithRetry(): Promise<pg.PoolClient> {
    try {
      return await super.connect();
    } catch (err) {
      const code = databaseErrorCode(err);
      if (this.ending || this.ended || isFinalConnectError(code)) throw err;
      this.hooks.onConnectRetry?.(code);
      await new Promise((resolve) => setTimeout(resolve, this.hooks.connectRetryDelayMs ?? CONNECT_RETRY_DELAY_MS));
      return await super.connect();
    }
  }
}

/**
 * Opens the connection pool. Nothing connects until the first query.
 * PRIVACY: `url` holds the password and is never logged; neither is any error message, only
 * its code (see the hooks).
 */
export function connectDatabase(url: string, hooks: DatabaseHooks = {}): DatabaseConnection {
  const pool = new RetryingPool(poolConfig(url), hooks);
  // Without a listener, an error on an idle client would crash the process. The pool removes
  // the dead client by itself; the next query opens a new connection.
  pool.on("error", (err) => hooks.onIdleError?.(databaseErrorCode(err)));
  // No `logger`: Drizzle's query log prints parameters.
  const db = drizzle({ client: pool, schema });
  return {
    db,
    migrate: () => migrate(db, { migrationsFolder: MIGRATIONS_FOLDER }),
    close: () => pool.end(),
  };
}
