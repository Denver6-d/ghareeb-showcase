import websocket from "@fastify/websocket";
import Fastify, { LogController, type FastifyInstance } from "fastify";
import { createAccount, inactiveBeforeDay, InMemoryAccountStore, type AccountStore } from "./accounts.js";
import { registerAdminRoutes } from "./admin.js";
import { InMemoryBlockStore, type BlockStore } from "./blocks.js";
import type { MessageFilter } from "./chat.js";
import {
  ACCOUNT_CREATION_LIMIT,
  ADMIN_FAILED_AUTH_LIMIT,
  AFTER_CHAT_WINDOW_MS,
  AUTH_TIMEOUT_MS,
  DEFAULT_INACTIVE_ACCOUNT_MONTHS,
  DEFAULT_ONLINE_DISPLAY_MIN,
  DEFAULT_REPORT_RETENTION_DAYS,
  HEARTBEAT_INTERVAL_MS,
  INACTIVE_ACCOUNT_BATCH,
  MAX_PAYLOAD_BYTES,
  PRESENCE_INTERVAL_MS,
  RECONNECT_GRACE_MS,
  REPORT_PURGE_INTERVAL_MS,
} from "./config.js";
import { allowAllMatches, type CanMatch } from "./matching.js";
import { clientAddress, describeChain } from "./proxy.js";
import { storeErrorCode } from "./db/errors.js";
import { KeyedRateLimiter } from "./rate-limit.js";
import { InMemoryReportStore, type ReportStore } from "./reports.js";
import { createSafetyFilter } from "./safety/filter.js";
import type { ModerationClient } from "./safety/moderation.js";
import { Hub } from "./ws.js";

export interface AppOptions {
  logger?: boolean;
  /** Where the log lines go instead of the console. Tests use it to read what was logged. */
  logStream?: { write(line: string): void };
  accounts?: AccountStore;
  /** Replaces the whole safety filter. By default the server builds the real one. */
  filter?: MessageFilter;
  /** Key for the OpenAI Moderation API. Without it only the local safety layers run. */
  openaiApiKey?: string | undefined;
  moderationTimeoutMs?: number;
  /** Replaces the OpenAI client. Tests pass a fake, so they never use the network. */
  moderationClient?: ModerationClient;
  canMatch?: CanMatch;
  accountCreationLimit?: { max: number; windowMs: number };
  authTimeoutMs?: number;
  /** Below this many online users, presence carries `online: null`. Default 10. */
  onlineDisplayMin?: number;
  reports?: ReportStore;
  blocks?: BlockStore;
  /** Bearer token for the admin routes. Without it the admin routes do not exist. */
  adminToken?: string | undefined;
  /** Reported message text is deleted this many days after the report. Default 90. */
  reportRetentionDays?: number;
  /** An account that has not signed in for this many months is deleted. Default 12. */
  inactiveAccountMonths?: number;
  /** Admin routes: how many wrong tokens one IP address may send per window. */
  adminFailedAuthLimit?: { max: number; windowMs: number };
  /** Called each time the hourly cleanup has finished. Tests wait for it. */
  afterHourlyCleanup?: () => void;
  /**
   * True only behind the platform's proxy (TRUST_PROXY=true on Render): the client address for
   * the account-creation limit is then read from X-Forwarded-For (see proxy.ts). Default false:
   * the header is ignored and the address of the TCP connection counts.
   */
  trustProxy?: boolean;
}

export async function buildApp(options: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logStream ? { stream: options.logStream } : (options.logger ?? false),
    // Fastify's default request log includes the full URL. A client that wrongly puts its
    // token in the query string must not end up in the logs, so we log our own events only.
    logController: new LogController({ disableRequestLogging: true }),
  });

  const accounts = options.accounts ?? new InMemoryAccountStore();
  const reports = options.reports ?? new InMemoryReportStore();
  const blocks = options.blocks ?? new InMemoryBlockStore();
  const creationLimit = options.accountCreationLimit ?? ACCOUNT_CREATION_LIMIT;
  const creationLimiter = new KeyedRateLimiter(creationLimit.max, creationLimit.windowMs);
  const trustProxy = options.trustProxy ?? false;
  let chainLogged = false;

  const filter =
    options.filter ??
    createSafetyFilter({
      openaiApiKey: options.openaiApiKey,
      timeoutMs: options.moderationTimeoutMs,
      moderation: options.moderationClient,
      log: app.log,
    });

  const hub = new Hub({
    accounts,
    filter,
    canMatch: options.canMatch ?? allowAllMatches,
    log: app.log,
    authTimeoutMs: options.authTimeoutMs ?? AUTH_TIMEOUT_MS,
    onlineDisplayMin: options.onlineDisplayMin ?? DEFAULT_ONLINE_DISPLAY_MIN,
    graceMs: RECONNECT_GRACE_MS,
    afterChatWindowMs: AFTER_CHAT_WINDOW_MS,
    reports,
    blocks,
  });
  hub.startHeartbeat(HEARTBEAT_INTERVAL_MS);
  hub.startPresence(PRESENCE_INTERVAL_MS);

  // Reported text is the only chat text the server stores. It is deleted after the retention period.
  const retentionMs = (options.reportRetentionDays ?? DEFAULT_REPORT_RETENTION_DAYS) * 24 * 60 * 60 * 1000;
  const purgeReportText = async (): Promise<void> => {
    const now = Date.now();
    try {
      const deleted = await reports.deleteTextBefore(now - retentionMs, now);
      if (deleted > 0) app.log.info({ event: "report_text_deleted", reports: deleted });
    } catch (err) {
      // The database cannot be reached: nothing was deleted, and the next hourly run tries again.
      // Only the code is logged.
      app.log.error({ event: "database_error", operation: "report_purge", code: storeErrorCode(err) });
    }
  };
  // Accounts nobody has signed in to for a year (by default) are deleted, exactly as if their
  // owner had asked: the same code as delete_account. Reports are kept as they are for any
  // deleted account (see ReportStore.forgetAccount).
  const inactiveMonths = options.inactiveAccountMonths ?? DEFAULT_INACTIVE_ACCOUNT_MONTHS;
  const deleteInactiveAccounts = async (): Promise<void> => {
    try {
      const deleted = await hub.deleteInactiveAccounts(
        inactiveBeforeDay(new Date(), inactiveMonths),
        INACTIVE_ACCOUNT_BATCH,
      );
      // A count only: the ids of deleted accounts are never logged.
      if (deleted > 0) app.log.info({ event: "inactive_accounts_deleted", accounts: deleted });
    } catch (err) {
      // The database cannot be reached. What was deleted stays deleted; the rest waits an hour.
      app.log.error({ event: "database_error", operation: "inactive_cleanup", code: storeErrorCode(err) });
    }
  };
  // One after the other: first the accounts, then the reports. A report about an account
  // deleted in this run whose text had already expired is then removed in the same run.
  const hourlyCleanup = async (): Promise<void> => {
    await deleteInactiveAccounts();
    await purgeReportText();
    options.afterHourlyCleanup?.();
  };
  const purgeTimer = setInterval(() => void hourlyCleanup(), REPORT_PURGE_INTERVAL_MS);
  purgeTimer.unref();

  app.addHook("onClose", async () => {
    clearInterval(purgeTimer);
    hub.stop();
  });

  // The default 404 handler logs the requested URL, so replace it.
  app.setNotFoundHandler((_request, reply) => {
    void reply.code(404).send({ error: "not_found" });
  });

  await app.register(websocket, { options: { maxPayload: MAX_PAYLOAD_BYTES } });

  // Answers from memory: it never touches a store. An uptime monitor calls it every few minutes
  // to keep the free web service awake, and that must not keep the database awake too.
  app.get("/healthz", async () => ({ ok: true }));

  app.post("/v1/accounts", async (request, reply) => {
    const now = Date.now();
    // Fastify's own trustProxy stays off, so request.ip is the address of the TCP connection.
    const forwardedFor = request.headers["x-forwarded-for"];
    const address = clientAddress(request.ip, forwardedFor, trustProxy);
    if (trustProxy && !chainLogged) {
      // Once per start: kinds of address only, never an address. `client` should be "public".
      chainLogged = true;
      app.log.info({ event: "proxy_chain", ...describeChain(request.ip, forwardedFor, trustProxy) });
    }
    if (!creationLimiter.allow(address, now)) {
      const retryAfter = Math.ceil(creationLimiter.retryAfterMs(address, now) / 1000);
      app.log.info({ event: "account_creation_rate_limited" });
      return reply.code(429).header("retry-after", String(retryAfter)).send({ error: "rate_limited" });
    }
    let account;
    try {
      account = await createAccount(accounts);
    } catch (err) {
      // The database cannot be reached. Only the code is logged, never the error itself. The
      // app treats any answer other than 201 as "try again later".
      app.log.error({ event: "database_error", operation: "create_account", code: storeErrorCode(err) });
      return reply.code(503).send({ error: "unavailable" });
    }
    app.log.info({ event: "account_created", accountId: account.accountId });
    return reply.code(201).send(account);
  });

  // Admin routes exist only when a token is configured. Without one they answer 404 like any
  // unknown path.
  if (options.adminToken) {
    await registerAdminRoutes(app, {
      token: options.adminToken,
      reports,
      accounts,
      hub,
      trustProxy,
      failedAuthLimit: options.adminFailedAuthLimit ?? ADMIN_FAILED_AUTH_LIMIT,
    });
  }

  // The query string is never read: the token is only accepted in the first WebSocket message.
  app.get("/v1/ws", { websocket: true }, (socket) => {
    hub.handleConnection(socket);
  });

  return app;
}
