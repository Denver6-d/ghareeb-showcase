import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import {
  REPORT_REASONS,
  REPORT_STATUSES,
  type NewReport,
  type Report,
  type ReportedMessage,
  type ReportReason,
  type ReportStatus,
  type ReportStore,
} from "../reports.js";
import type { Database } from "./client.js";
import { guarded } from "./errors.js";
import { reportMessages, reports } from "./schema.js";

// Reports in PostgreSQL. It behaves exactly like InMemoryReportStore: both pass the tests in
// src/reports.contract.ts.
//
// PRIVACY: report_messages is the ONLY place chat text is stored, and only for a report. Its rows
// are deleted by deleteTextBefore after the retention period; the report row stays, unless the
// reported account was deleted: then the row goes too. Every query
// runs inside `guarded`, so a failure leaves this class as a StoreUnavailableError with a code
// only: never the query, never its parameters (which can be reported text).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ReportRow = typeof reports.$inferSelect;
type MessageRow = typeof reportMessages.$inferSelect;

function isReason(value: string): value is ReportReason {
  return (REPORT_REASONS as readonly string[]).includes(value);
}

function isStatus(value: string): value is ReportStatus {
  return (REPORT_STATUSES as readonly string[]).includes(value);
}

function toMessage(row: MessageRow): ReportedMessage {
  return { messageId: row.messageId, from: row.fromSide === "reported" ? "reported" : "reporter", text: row.text };
}

function toReport(row: ReportRow, messages: readonly ReportedMessage[]): Report {
  // The table's CHECK constraints allow only these values; this is a second line of defence.
  if (!isReason(row.reason) || !isStatus(row.status)) throw new Error("unexpected value in the reports table");
  return {
    id: row.id,
    reportedAccountId: row.reportedAccountId,
    reporterAccountId: row.reporterAccountId,
    chatId: row.chatId,
    reason: row.reason,
    messages,
    unverifiedCount: row.unverifiedCount,
    hasEvidence: row.hasEvidence,
    priority: row.priority,
    createdAt: row.createdAt.getTime(),
    status: row.status,
    textDeletedAt: row.textDeletedAt === null ? null : row.textDeletedAt.getTime(),
  };
}

export class PgReportStore implements ReportStore {
  private readonly db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async add(report: NewReport): Promise<Report> {
    const id = randomUUID();
    // The report and its messages are saved together, or not at all.
    await guarded(() =>
      this.db.transaction(async (tx) => {
        await tx.insert(reports).values({
          id,
          reportedAccountId: report.reportedAccountId,
          reporterAccountId: report.reporterAccountId,
          chatId: report.chatId,
          reason: report.reason,
          unverifiedCount: report.unverifiedCount,
          hasEvidence: report.hasEvidence,
          priority: report.priority,
          createdAt: new Date(report.createdAt),
        });
        if (report.messages.length > 0) {
          await tx.insert(reportMessages).values(
            report.messages.map((message, position) => ({
              reportId: id,
              position,
              messageId: message.messageId,
              fromSide: message.from,
              text: message.text,
            })),
          );
        }
      }),
    );
    return { ...report, id, status: "open", textDeletedAt: null };
  }

  async get(id: string): Promise<Report | undefined> {
    if (!UUID.test(id)) return undefined;
    const rows = await guarded(() => this.db.select().from(reports).where(eq(reports.id, id)).limit(1));
    const row = rows[0];
    if (!row) return undefined;
    const messages = await this.messagesOf([id]);
    return toReport(row, messages.get(id) ?? []);
  }

  async list(status?: ReportStatus): Promise<Report[]> {
    const rows = await guarded(() =>
      this.db
        .select()
        .from(reports)
        .where(status === undefined ? undefined : eq(reports.status, status))
        .orderBy(desc(reports.priority), desc(reports.createdAt), asc(reports.id)),
    );
    const messages = await this.messagesOf(rows.map((row) => row.id));
    return rows.map((row) => toReport(row, messages.get(row.id) ?? []));
  }

  async setStatus(id: string, status: ReportStatus): Promise<Report | undefined> {
    if (!UUID.test(id)) return undefined;
    const updated = await guarded(() =>
      this.db.update(reports).set({ status }).where(eq(reports.id, id)).returning({ id: reports.id }),
    );
    if (updated.length === 0) return undefined;
    return this.get(id);
  }

  async hasReport(reporterAccountId: string, chatId: string): Promise<boolean> {
    if (!UUID.test(reporterAccountId) || !UUID.test(chatId)) return false;
    const rows = await guarded(() =>
      this.db
        .select({ id: reports.id })
        .from(reports)
        .where(and(eq(reports.reporterAccountId, reporterAccountId), eq(reports.chatId, chatId)))
        .limit(1),
    );
    return rows.length > 0;
  }

  async countDistinctReportersWithEvidence(reportedAccountId: string, since: number): Promise<number> {
    if (!UUID.test(reportedAccountId)) return 0;
    const rows = await guarded(() =>
      this.db
        .select({
          // count(DISTINCT ...) skips NULL: a reporter who deleted their account counts per report.
          reporters: sql<number>`(count(DISTINCT ${reports.reporterAccountId}) + count(*) FILTER (WHERE ${reports.reporterAccountId} IS NULL))::int`,
        })
        .from(reports)
        .where(
          and(
            eq(reports.reportedAccountId, reportedAccountId),
            eq(reports.hasEvidence, true),
            gte(reports.createdAt, new Date(since)),
          ),
        ),
    );
    return rows[0]?.reporters ?? 0;
  }

  async countReportsByReporterAfter(reporterAccountId: string, after: number): Promise<number> {
    if (!UUID.test(reporterAccountId)) return 0;
    const rows = await guarded(() =>
      this.db
        .select({ reports: count() })
        .from(reports)
        .where(and(eq(reports.reporterAccountId, reporterAccountId), gt(reports.createdAt, new Date(after)))),
    );
    return rows[0]?.reports ?? 0;
  }

  async deleteTextBefore(cutoff: number, now: number): Promise<number> {
    // Both in one transaction: a report is never marked without its text being gone, or the reverse.
    return guarded(() =>
      this.db.transaction(async (tx) => {
        const expired = await tx
          .update(reports)
          .set({ textDeletedAt: new Date(now) })
          .where(and(lt(reports.createdAt, new Date(cutoff)), isNull(reports.textDeletedAt)))
          .returning({ id: reports.id });
        if (expired.length > 0) {
          await tx.delete(reportMessages).where(
            inArray(
              reportMessages.reportId,
              expired.map((row) => row.id),
            ),
          );
        }
        // A report about a deleted account is kept only as long as its text.
        await tx.delete(reports).where(and(isNull(reports.reportedAccountId), isNotNull(reports.textDeletedAt)));
        return expired.length;
      }),
    );
  }

  async forgetAccount(accountId: string): Promise<void> {
    if (!UUID.test(accountId)) return;
    // What the foreign keys do by themselves when the account row is deleted (ON DELETE SET
    // NULL). Done here too, so the stores can be called in any order.
    await guarded(() =>
      this.db.transaction(async (tx) => {
        await tx.update(reports).set({ reportedAccountId: null }).where(eq(reports.reportedAccountId, accountId));
        await tx.update(reports).set({ reporterAccountId: null }).where(eq(reports.reporterAccountId, accountId));
      }),
    );
  }

  /** The messages of these reports, in their order, by report id. */
  private async messagesOf(ids: readonly string[]): Promise<Map<string, ReportedMessage[]>> {
    const byReport = new Map<string, ReportedMessage[]>();
    if (ids.length === 0) return byReport;
    const rows = await guarded(() =>
      this.db
        .select()
        .from(reportMessages)
        .where(inArray(reportMessages.reportId, [...ids]))
        .orderBy(asc(reportMessages.reportId), asc(reportMessages.position)),
    );
    for (const row of rows) {
      const list = byReport.get(row.reportId) ?? [];
      list.push(toMessage(row));
      byReport.set(row.reportId, list);
    }
    return byReport;
  }
}
