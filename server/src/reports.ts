import { randomUUID } from "node:crypto";

// Reports. PRIVACY: reported messages are the ONLY chat text the server ever stores, and only
// after a user reports. The text is deleted after the retention period (90 days by default).
// The reporter's account id is kept so a person cannot count as several reporters, but it is
// never shown to the admin.

export const REPORT_REASONS = [
  "harassment",
  "sexual",
  "hate",
  "spam",
  "personal_info",
  "minor",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = ["open", "dismissed", "actioned"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** One verified message of a report. `from` says which side sent it, without an account id. */
export interface ReportedMessage {
  readonly messageId: string;
  readonly from: "reported" | "reporter";
  readonly text: string;
}

export interface Report {
  readonly id: string;
  readonly reportedAccountId: string;
  /** Internal only: never returned by the admin routes. */
  readonly reporterAccountId: string;
  readonly chatId: string;
  readonly reason: ReportReason;
  /** Only the messages whose seal matched. Emptied after the retention period. */
  readonly messages: readonly ReportedMessage[];
  /** How many submitted messages failed verification (changed, unknown, or from another chat). */
  readonly unverifiedCount: number;
  /**
   * True if at least one verified message was sent by the reported account. Only such reports
   * count toward automatic suspension. Kept after the text is deleted.
   */
  readonly hasEvidence: boolean;
  /** Listed before every other report: a "minor" report that has no evidence. */
  readonly priority: boolean;
  readonly createdAt: number;
  readonly status: ReportStatus;
  /** Set when the message text was deleted after the retention period. */
  readonly textDeletedAt: number | null;
}

export type NewReport = Omit<Report, "id" | "status" | "textDeletedAt">;

/**
 * Storage for reports. Two implementations: InMemoryReportStore below (tests, and development
 * without a database) and PgReportStore (src/db/report-store.ts). Both pass the same contract
 * tests (reports.contract.ts). A method may reject when the storage is unreachable.
 */
export interface ReportStore {
  add(report: NewReport): Promise<Report>;
  get(id: string): Promise<Report | undefined>;
  /** Priority reports first, then newest first. Every report if no status is given. */
  list(status?: ReportStatus): Promise<Report[]>;
  setStatus(id: string, status: ReportStatus): Promise<Report | undefined>;
  /** True if this account already reported this chat. */
  hasReport(reporterAccountId: string, chatId: string): Promise<boolean>;
  /**
   * How many different accounts reported this account since the given time, counting only
   * reports with evidence (hasEvidence).
   */
  countDistinctReportersWithEvidence(reportedAccountId: string, since: number): Promise<number>;
  /**
   * How many reports this account filed strictly after the given time, with or without evidence.
   * The daily report limit is counted with it, so the limit survives a restart.
   */
  countReportsByReporterAfter(reporterAccountId: string, after: number): Promise<number>;
  /** Deletes the message text of every report created before the cutoff. Returns how many. */
  deleteTextBefore(cutoff: number, now: number): Promise<number>;
}

export class InMemoryReportStore implements ReportStore {
  private readonly reports = new Map<string, Report>();

  async add(report: NewReport): Promise<Report> {
    const stored: Report = { ...report, id: randomUUID(), status: "open", textDeletedAt: null };
    this.reports.set(stored.id, stored);
    return stored;
  }

  async get(id: string): Promise<Report | undefined> {
    return this.reports.get(id);
  }

  async list(status?: ReportStatus): Promise<Report[]> {
    return [...this.reports.values()]
      .filter((report) => status === undefined || report.status === status)
      .sort((a, b) => Number(b.priority) - Number(a.priority) || b.createdAt - a.createdAt);
  }

  async setStatus(id: string, status: ReportStatus): Promise<Report | undefined> {
    const report = this.reports.get(id);
    if (!report) return undefined;
    const updated: Report = { ...report, status };
    this.reports.set(id, updated);
    return updated;
  }

  async hasReport(reporterAccountId: string, chatId: string): Promise<boolean> {
    for (const report of this.reports.values()) {
      if (report.reporterAccountId === reporterAccountId && report.chatId === chatId) return true;
    }
    return false;
  }

  async countDistinctReportersWithEvidence(reportedAccountId: string, since: number): Promise<number> {
    const reporters = new Set<string>();
    for (const report of this.reports.values()) {
      if (report.reportedAccountId === reportedAccountId && report.hasEvidence && report.createdAt >= since) {
        reporters.add(report.reporterAccountId);
      }
    }
    return reporters.size;
  }

  async countReportsByReporterAfter(reporterAccountId: string, after: number): Promise<number> {
    let count = 0;
    for (const report of this.reports.values()) {
      if (report.reporterAccountId === reporterAccountId && report.createdAt > after) count += 1;
    }
    return count;
  }

  async deleteTextBefore(cutoff: number, now: number): Promise<number> {
    let deleted = 0;
    for (const report of this.reports.values()) {
      if (report.createdAt >= cutoff || report.textDeletedAt !== null) continue;
      this.reports.set(report.id, { ...report, messages: [], textDeletedAt: now });
      deleted += 1;
    }
    return deleted;
  }

  /** Everything the store holds. For tests. */
  snapshot(): Report[] {
    return [...this.reports.values()];
  }
}
