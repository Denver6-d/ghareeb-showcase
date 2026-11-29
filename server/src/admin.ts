import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AccountStore } from "./accounts.js";
import { StoreUnavailableError } from "./db/errors.js";
import { REPORT_STATUSES, type Report, type ReportStore } from "./reports.js";
import type { Hub } from "./ws.js";

// Admin routes, for the project owner only. They exist only when ADMIN_TOKEN is set.
// Every request needs "Authorization: Bearer <ADMIN_TOKEN>". The reporter's account id is never
// returned. The token is never logged.

export interface AdminOptions {
  readonly token: string;
  readonly reports: ReportStore;
  readonly accounts: AccountStore;
  readonly hub: Hub;
}

/** A report as the admin sees it: no reporter account id, no chat id. */
export interface AdminReport {
  id: string;
  /** A "minor" report without evidence: listed first, needs a human decision. */
  priority: boolean;
  /** At least one verified message from the reported account. */
  hasEvidence: boolean;
  reportedAccountId: string;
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
  const { reports, accounts, hub } = options;

  const toAdmin = async (report: Report): Promise<AdminReport> => ({
    id: report.id,
    priority: report.priority,
    hasEvidence: report.hasEvidence,
    reportedAccountId: report.reportedAccountId,
    reportedAccountSuspended: (await accounts.findById(report.reportedAccountId))?.suspended ?? false,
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
      if (!isAuthorized(request.headers.authorization, expected)) {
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

      if (body.data.action === "suspend") await hub.suspendAccount(report.reportedAccountId, "admin");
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
  });
}
