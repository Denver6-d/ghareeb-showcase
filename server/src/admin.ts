import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AccountStore } from "./accounts.js";
import { StoreUnavailableError } from "./db/errors.js";
import { clientAddress } from "./proxy.js";
import { KeyedRateLimiter } from "./rate-limit.js";
import { REPORT_STATUSES, type Report, type ReportStore } from "./reports.js";
import type { Hub } from "./ws.js";

// Admin routes, for the project owner only. They exist only when ADMIN_TOKEN is set.
// Every request needs "Authorization: Bearer <ADMIN_TOKEN>". The reporter's account id is never
// returned. The token is never logged.
//
// WRONG TOKENS ARE LIMITED PER IP ADDRESS. Every request with a wrong or missing token counts
// against the address it came from (the same address logic as for account creation, proxy.ts).
// After `failedAuthLimit.max` of them within the window, every admin request from that address
// gets 429 until the window has passed, WITHOUT its token being looked at: otherwise guessing
// could simply go on. Requests with the right token are never counted, so normal use of the
// admin tool is not limited. The address is kept in memory only and never logged.
//
// A report about an account that its owner has deleted is still listed, with its evidence, until
// its text expires: `reportedAccountId` is then null, and it can only be dismissed.

export interface AdminOptions {
  readonly token: string;
  readonly reports: ReportStore;
  readonly accounts: AccountStore;
  readonly hub: Hub;
  /** True behind the platform's proxy: the client address is read from X-Forwarded-For. */
  readonly trustProxy: boolean;
  readonly failedAuthLimit: { readonly max: number; readonly windowMs: number };
}

/** A report as the admin sees it: no reporter account id, no chat id. */
export interface AdminReport {
  id: string;
  /** A "minor" report without evidence: listed first, needs a human decision. */
  priority: boolean;
  /** At least one verified message from the reported account. */
  hasEvidence: boolean;
  /** null: the reported account was deleted by its owner. */
  reportedAccountId: string | null;
  reportedAccountSuspended: boolean;
  reason: string;
  status: string;
  createdAt: string;
  messages: { from: "reported" | "reporter"; text: string }[];
  unverifiedCount: number;
  textDeletedAt: string | null;
}

const listQuery = z.object({ status: z.enum(REPORT_STATUSES).optional() });
const resolveBody = z.object({ action: z.enum(["dismiss", "suspend"]) });
const idParams = z.object({ id: z.string().min(1).max(64) });

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Compares the Authorization header with the token in constant time. */
function isAuthorized(header: string | undefined, expected: Buffer): boolean {
  const prefix = "Bearer ";
  if (header === undefined || !header.startsWith(prefix)) return false;
  // Both sides are hashed first, so the comparison always has equal lengths.
  return timingSafeEqual(digest(header.slice(prefix.length)), expected);
}

export async function registerAdminRoutes(app: FastifyInstance, options: AdminOptions): Promise<void> {
  const expected = digest(options.token);
  const { reports, accounts, hub, trustProxy } = options;
  const failures = new KeyedRateLimiter(options.failedAuthLimit.max, options.failedAuthLimit.windowMs);

  const toAdmin = async (report: Report): Promise<AdminReport> => ({
    id: report.id,
    priority: report.priority,
    hasEvidence: report.hasEvidence,
    reportedAccountId: report.reportedAccountId,
    reportedAccountSuspended:
      report.reportedAccountId === null
        ? false
        : ((await accounts.findById(report.reportedAccountId))?.suspended ?? false),
    reason: report.reason,
    status: report.status,
    createdAt: new Date(report.createdAt).toISOString(),
    messages: report.messages.map(({ from, text }) => ({ from, text })),
    unverifiedCount: report.unverifiedCount,
    textDeletedAt: report.textDeletedAt === null ? null : new Date(report.textDeletedAt).toISOString(),
  });

  await app.register(async (admin) => {
    // An admin route reads accounts (and suspends them) in the store. If the database cannot be
    // reached, the answer is 503 and the log carries the error code only. Any other error goes
    // on to Fastify's own handler, as before.
    admin.setErrorHandler((err, _request, reply) => {
      if (!(err instanceof StoreUnavailableError)) throw err;
      app.log.error({ event: "database_error", operation: "admin", code: err.code });
      return reply.code(503).send({ error: "unavailable" });
    });

    admin.addHook("onRequest", async (request: FastifyRequest, reply: FastifyReply) => {
      // Fastify's own trustProxy stays off, so request.ip is the address of the TCP connection.
      const address = clientAddress(request.ip, request.headers["x-forwarded-for"], trustProxy);
      const now = Date.now();
      const waitMs = failures.retryAfterMs(address, now);
      if (waitMs > 0) {
        // Too many wrong tokens from this address: refused before the token is even compared.
        app.log.warn({ event: "admin_rate_limited" });
        return reply
          .code(429)
          .header("retry-after", String(Math.ceil(waitMs / 1000)))
          .send({ error: "rate_limited" });
      }
      if (!isAuthorized(request.headers.authorization, expected)) {
        failures.allow(address, now);
        app.log.warn({ event: "admin_unauthorized" });
        return reply.code(401).send({ error: "unauthorized" });
      }
      return undefined;
    });

    admin.get("/admin/reports", async (request, reply) => {
      const query = listQuery.safeParse(request.query);
      if (!query.success) return reply.code(400).send({ error: "invalid_status" });
      const list = await reports.list(query.data.status);
      return { reports: await Promise.all(list.map(toAdmin)) };
    });

    admin.post("/admin/reports/:id/resolve", async (request, reply) => {
      const params = idParams.safeParse(request.params);
      const body = resolveBody.safeParse(request.body);
      if (!params.success || !body.success) return reply.code(400).send({ error: "invalid_request" });
      const report = await reports.get(params.data.id);
      if (!report) return reply.code(404).send({ error: "report_not_found" });
      if (report.status !== "open") return reply.code(409).send({ error: "already_resolved" });

      if (body.data.action === "suspend") {
        // The account was deleted by its owner: there is nothing left to suspend.
        if (report.reportedAccountId === null || !(await hub.suspendAccount(report.reportedAccountId, "admin"))) {
          return reply.code(409).send({ error: "account_deleted" });
        }
      }
      const updated = await reports.setStatus(report.id, body.data.action === "suspend" ? "actioned" : "dismissed");
      app.log.info({ event: "admin_report_resolved", reportId: report.id, action: body.data.action });
      return { report: await toAdmin(updated ?? report) };
    });

    admin.post("/admin/accounts/:id/unsuspend", async (request, reply) => {
      const params = idParams.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: "invalid_request" });
      if (!(await hub.unsuspendAccount(params.data.id))) {
        return reply.code(404).send({ error: "account_not_found" });
      }
      app.log.info({ event: "admin_account_unsuspended", accountId: params.data.id });
      return { accountId: params.data.id, suspended: false };
    });

    // For an owner who asks by email and quotes their account id (the app shows it to them).
    // It does exactly what delete_account does. It cannot be undone.
    admin.post("/admin/accounts/:id/delete", async (request, reply) => {
      const params = idParams.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: "invalid_request" });
      if (!(await hub.deleteAccountById(params.data.id))) {
        return reply.code(404).send({ error: "account_not_found" });
      }
      // No account id: the account no longer exists.
      app.log.info({ event: "admin_account_deleted" });
      return { deleted: true };
    });
  });
}
