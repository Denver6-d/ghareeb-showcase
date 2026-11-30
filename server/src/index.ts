import { buildApp } from "./app.js";
import { isProduction, loadConfig, loadEnvFile } from "./config.js";
import { describeDatabaseProblem } from "./db/check.js";
import { loadDatabaseConfig } from "./db/config.js";
import { closeServer, openStorage, prepareStorage } from "./db/storage.js";
import { loadTrustProxy } from "./proxy.js";
import { loadSafetyConfig } from "./safety/config.js";

/** A shutdown that takes longer than this is cut short. */
const SHUTDOWN_TIMEOUT_MS = 10_000;

loadEnvFile();
const config = loadConfig();
const safety = loadSafetyConfig();
// In production this refuses to start without DATABASE_URL (and loadSafetyConfig without the
// moderation key). The value is never logged: it holds the database password.
const database = loadDatabaseConfig();
const trustProxy = loadTrustProxy();

// The pool is created before the app so the stores can be passed in; nothing connects until
// prepareStorage below. The log functions are set right after the app exists.
let logDatabaseEvent = (_operation: string, _code: string): void => {};
const storage = openStorage(database, {
  onIdleError: (code) => logDatabaseEvent("idle_connection", code),
  onConnectRetry: (code) => logDatabaseEvent("connect_retry", code),
});

const app = await buildApp({
  logger: true,
  onlineDisplayMin: config.onlineDisplayMin,
  openaiApiKey: safety.openaiApiKey,
  moderationTimeoutMs: safety.moderationTimeoutMs,
  adminToken: config.adminToken,
  reportRetentionDays: config.reportRetentionDays,
  inactiveAccountMonths: config.inactiveAccountMonths,
  trustProxy,
  ...storage.stores,
});
// Codes only. An idle connection that drops (the database went to sleep or restarted) is
// normal with a hosted database: it is logged as a warning and the process goes on.
logDatabaseEvent = (operation, code) => app.log.warn({ event: "database_error", operation, code });

async function exitAfterClosing(exitCode: number): Promise<never> {
  await closeServer(app, storage);
  process.exit(exitCode);
}

if (storage.kind === "postgres") {
  // In production: apply the migrations first. Then, always: the database is reachable, every
  // migration is applied, and the role may do what the stores do. Otherwise the server does
  // not start: it would only fail later, one sign-in at a time.
  const ready = await prepareStorage(storage, { production: isProduction() });
  if (!ready.ok && ready.stage === "migrate") {
    app.log.fatal(
      { event: "database_migration_failed", code: ready.code },
      `the migrations could not be applied (code ${ready.code}): check DATABASE_URL and that its role may create tables`,
    );
    await exitAfterClosing(1);
  } else if (!ready.ok) {
    const { problem, code } = ready.check;
    app.log.fatal({ event: "database_check_failed", problem, code }, describeDatabaseProblem(problem, code));
    await exitAfterClosing(1);
  }
  // One line, no URL and no host. `migrated`: the migrations were applied at this start.
  app.log.info({ event: "storage", storage: "postgres", migrated: isProduction() }, "storage: postgres");
} else {
  app.log.warn({
    event: "storage_in_memory",
    reason:
      "DATABASE_URL is not set: accounts, blocks, reports and suspensions are kept in memory and are LOST when the server restarts",
  });
}

// Shutdown: every WebSocket first, then the pool (see closeServer). A second signal stops at once.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    app.log.info({ event: "shutdown", signal });
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    void exitAfterClosing(0);
  });
}

try {
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  app.log.error({ event: "listen_failed", errorName: err instanceof Error ? err.name : "unknown" });
  await exitAfterClosing(1);
}
