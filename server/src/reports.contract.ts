import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { NewReport, ReportedMessage, ReportStore } from "./reports.js";

// The behaviour every ReportStore must have. The same tests run against the in-memory store and
// the PostgreSQL store (reports.contract.test.ts). All dates are fixed.

export interface ReportStoreSetup {
  readonly store: ReportStore;
  /** A new account id that the store accepts (a database needs the account to exist). */
  newAccount(): Promise<string>;
}

const DAY = 24 * 60 * 60 * 1000;
const at = (iso: string): number => new Date(iso).getTime();

/** `setup` is called before every test and must start from an empty store. */
export function reportStoreContract(name: string, setup: () => Promise<ReportStoreSetup>): void {
  describe(`ReportStore contract: ${name}`, () => {
    let store: ReportStore;
    let reporter: string;
    let reported: string;
    let other: string;

    function message(from: "reported" | "reporter", text: string): ReportedMessage {
      return { messageId: randomUUID(), from, text };
    }

    function newReport(overrides: Partial<NewReport> = {}): NewReport {
      return {
        reportedAccountId: reported,
        reporterAccountId: reporter,
        chatId: randomUUID(),
        reason: "harassment",
        messages: [message("reported", "كلام مسيء"), message("reporter", "ليش تحجي هيج؟")],
        unverifiedCount: 1,
        hasEvidence: true,
        priority: false,
        createdAt: at("2026-11-28T12:00:00.000Z"),
        ...overrides,
      };
    }

    let newAccount: () => Promise<string>;

    beforeEach(async () => {
      ({ store, newAccount } = await setup());
      reporter = await newAccount();
      reported = await newAccount();
      other = await newAccount();
    });

    describe("add and get", () => {
      it("stores a report as open, with its text, and gives it back exactly", async () => {
        const input = newReport();
        const stored = await store.add(input);
        expect(stored).toEqual({ ...input, id: stored.id, status: "open", textDeletedAt: null });
        expect(stored.id).toMatch(/^[0-9a-f-]{36}$/);
        expect(await store.get(stored.id)).toEqual(stored);
      });

      it("keeps up to 50 messages in their order, with long Arabic text", async () => {
        const messages = Array.from({ length: 50 }, (_, i) =>
          message(i % 2 === 0 ? "reported" : "reporter", i === 7 ? "م".repeat(1000) : `رسالة ${i}`),
        );
        const stored = await store.add(newReport({ messages }));
        expect((await store.get(stored.id))?.messages).toEqual(messages);
      });

      it("keeps a report with no verified message", async () => {
        const stored = await store.add(
          newReport({ messages: [], unverifiedCount: 3, hasEvidence: false, priority: true, reason: "minor" }),
        );
        expect(await store.get(stored.id)).toEqual(stored);
      });

      it("returns undefined for an unknown id", async () => {
        await store.add(newReport());
        expect(await store.get(randomUUID())).toBeUndefined();
        expect(await store.get("not-an-id")).toBeUndefined();
      });
    });

    describe("list", () => {
      it("puts priority reports first, then the newest first, and filters by status", async () => {
        const older = await store.add(newReport({ createdAt: at("2026-11-20T00:00:00Z") }));
        const newer = await store.add(newReport({ createdAt: at("2026-11-27T00:00:00Z") }));
        const priority = await store.add(
          newReport({ createdAt: at("2026-11-10T00:00:00Z"), priority: true, reason: "minor", hasEvidence: false }),
        );
        const dismissed = await store.add(newReport({ createdAt: at("2026-11-28T00:00:00Z") }));
        await store.setStatus(dismissed.id, "dismissed");

        expect((await store.list("open")).map((r) => r.id)).toEqual([priority.id, newer.id, older.id]);
        expect((await store.list("dismissed")).map((r) => r.id)).toEqual([dismissed.id]);
        expect(await store.list("actioned")).toEqual([]);
        expect((await store.list()).map((r) => r.id)).toEqual([priority.id, dismissed.id, newer.id, older.id]);
      });

      it("gives each report with its messages", async () => {
        const stored = await store.add(newReport());
        expect(await store.list()).toEqual([stored]);
      });
    });

    describe("setStatus", () => {
      it("changes the status and returns the updated report", async () => {
        const stored = await store.add(newReport());
        expect(await store.setStatus(stored.id, "actioned")).toEqual({ ...stored, status: "actioned" });
        expect((await store.get(stored.id))?.status).toBe("actioned");
      });

      it("returns undefined for an unknown report", async () => {
        expect(await store.setStatus(randomUUID(), "dismissed")).toBeUndefined();
        expect(await store.setStatus("not-an-id", "dismissed")).toBeUndefined();
      });
    });

    describe("hasReport", () => {
      it("is true only for this reporter and this chat", async () => {
        const chatId = randomUUID();
        await store.add(newReport({ chatId }));
        expect(await store.hasReport(reporter, chatId)).toBe(true);
        expect(await store.hasReport(reporter, randomUUID())).toBe(false);
        expect(await store.hasReport(reported, chatId)).toBe(false);
        expect(await store.hasReport(reporter, "not-an-id")).toBe(false);
      });
    });

    describe("counting reporters for automatic suspension", () => {
      it("counts different reporters with evidence since the given time (inclusive)", async () => {
        const since = at("2026-11-27T12:00:00.000Z");
        const second = await newAccount();
        const third = await newAccount();
        // The same reporter twice counts once.
        await store.add(newReport({ createdAt: since }));
        await store.add(newReport({ createdAt: since + 1000 }));
        await store.add(newReport({ reporterAccountId: second, createdAt: since + 2000 }));
        // Not counted: without evidence, too old, or about someone else.
        await store.add(newReport({ reporterAccountId: third, hasEvidence: false, messages: [] }));
        await store.add(newReport({ reporterAccountId: third, createdAt: since - 1 }));
        await store.add(newReport({ reporterAccountId: third, reportedAccountId: other }));

        expect(await store.countDistinctReportersWithEvidence(reported, since)).toBe(2);
        expect(await store.countDistinctReportersWithEvidence(reported, since - 1)).toBe(3);
        expect(await store.countDistinctReportersWithEvidence(other, 0)).toBe(1);
        expect(await store.countDistinctReportersWithEvidence(randomUUID(), 0)).toBe(0);
      });

      it("still counts reports whose text was deleted", async () => {
        await store.add(newReport({ createdAt: at("2026-08-01T00:00:00Z") }));
        await store.deleteTextBefore(at("2026-09-01T00:00:00Z"), at("2026-11-28T00:00:00Z"));
        expect(await store.countDistinctReportersWithEvidence(reported, 0)).toBe(1);
      });
    });

    describe("counting a reporter's reports for the daily limit", () => {
      it("counts every report by this reporter strictly after the given time, with or without evidence", async () => {
        const now = at("2026-11-28T12:00:00.000Z");
        const after = now - DAY;
        await store.add(newReport({ createdAt: after })); // exactly 24 hours ago: no longer counted
        await store.add(newReport({ createdAt: after + 1 }));
        await store.add(newReport({ createdAt: now, hasEvidence: false, messages: [] }));
        await store.add(newReport({ reporterAccountId: other, createdAt: now }));

        expect(await store.countReportsByReporterAfter(reporter, after)).toBe(2);
        expect(await store.countReportsByReporterAfter(reporter, after - 1)).toBe(3);
        expect(await store.countReportsByReporterAfter(other, after)).toBe(1);
        expect(await store.countReportsByReporterAfter(reported, after)).toBe(0);
        expect(await store.countReportsByReporterAfter("not-an-id", after)).toBe(0);
      });
    });

    describe("forgetAccount: an account is being deleted", () => {
      const now = at("2026-11-28T03:00:00.000Z");
      const cutoff = now - 90 * DAY;

      it("the reporter is deleted: the report stays whole, without the reporter's id", async () => {
        const stored = await store.add(newReport());

        await store.forgetAccount(reporter);

        expect(await store.get(stored.id)).toEqual({ ...stored, reporterAccountId: null });
        expect(await store.list("open")).toEqual([{ ...stored, reporterAccountId: null }]);
        // Nothing can be looked up by the deleted id any more.
        expect(await store.hasReport(reporter, stored.chatId)).toBe(false);
        expect(await store.countReportsByReporterAfter(reporter, 0)).toBe(0);
      });

      it("the reported account is deleted: the report and its text stay, without that id", async () => {
        const stored = await store.add(newReport());

        await store.forgetAccount(reported);

        const kept = await store.get(stored.id);
        expect(kept).toEqual({ ...stored, reportedAccountId: null });
        expect(kept?.messages).toEqual(stored.messages);
        expect(kept?.hasEvidence).toBe(true);
        expect(await store.list()).toEqual([{ ...stored, reportedAccountId: null }]);
        expect(await store.countDistinctReportersWithEvidence(reported, 0)).toBe(0);
        // The reporter's own bookkeeping is untouched.
        expect(await store.hasReport(reporter, stored.chatId)).toBe(true);
        expect(await store.countReportsByReporterAfter(reporter, 0)).toBe(1);
      });

      it("touches the deleted account's reports only", async () => {
        const mine = await store.add(newReport());
        const unrelated = await store.add(newReport({ reportedAccountId: other, reporterAccountId: reporter }));
        const third = await newAccount();

        await store.forgetAccount(third);
        expect(await store.get(mine.id)).toEqual(mine);

        await store.forgetAccount(reported);
        expect(await store.get(unrelated.id)).toEqual(unrelated);
      });

      it("an account that was both reporter and reported loses its id in both places", async () => {
        const byMe = await store.add(newReport({ reportedAccountId: other, reporterAccountId: reported }));
        const aboutMe = await store.add(newReport());
        await store.forgetAccount(reported);
        expect(await store.get(byMe.id)).toEqual({ ...byMe, reporterAccountId: null });
        expect(await store.get(aboutMe.id)).toEqual({ ...aboutMe, reportedAccountId: null });
      });

      it("a deleted reporter still counts toward the reported account's suspension, once per report", async () => {
        const second = await newAccount();
        const third = await newAccount();
        await store.add(newReport());
        await store.add(newReport({ reporterAccountId: second }));
        await store.add(newReport({ reporterAccountId: third }));
        await store.add(newReport({ reporterAccountId: third, hasEvidence: false, messages: [] }));
        expect(await store.countDistinctReportersWithEvidence(reported, 0)).toBe(3);

        await store.forgetAccount(second);
        await store.forgetAccount(third);

        // Still three: deleting your account does not withdraw your report. The one without
        // evidence still does not count.
        expect(await store.countDistinctReportersWithEvidence(reported, 0)).toBe(3);
        expect(await store.countDistinctReportersWithEvidence(reported, at("2026-11-28T12:00:00.001Z"))).toBe(0);
      });

      it("is harmless twice, and for an id that is unknown or not an id", async () => {
        const stored = await store.add(newReport());
        await store.forgetAccount(reporter);
        await store.forgetAccount(reporter);
        await store.forgetAccount(randomUUID());
        await store.forgetAccount("nobody");
        expect(await store.get(stored.id)).toEqual({ ...stored, reporterAccountId: null });
      });

      describe("and the retention job", () => {
        it("a report ABOUT a deleted account is deleted entirely when its text expires, and not before", async () => {
          const old = await store.add(newReport({ createdAt: cutoff - 1 }));
          const recent = await store.add(newReport({ createdAt: at("2026-11-27T00:00:00Z") }));
          const oldAboutOther = await store.add(newReport({ reportedAccountId: other, createdAt: cutoff - 1 }));
          await store.forgetAccount(reported);

          // Two reports lose their text in this run: the return value counts those, as before.
          expect(await store.deleteTextBefore(cutoff, now)).toBe(2);

          // Expired: nothing of it is left.
          expect(await store.get(old.id)).toBeUndefined();
          // Not yet 90 days old: the evidence is still there.
          expect(await store.get(recent.id)).toEqual({ ...recent, reportedAccountId: null });
          // About an account that still exists: only the text goes, as always.
          expect(await store.get(oldAboutOther.id)).toEqual({ ...oldAboutOther, messages: [], textDeletedAt: now });
          expect((await store.list()).map((r) => r.id).sort()).toEqual([recent.id, oldAboutOther.id].sort());

          // 90 days after the recent one was made, it goes too.
          const later = at("2026-11-27T00:00:00Z") + 90 * DAY + 1;
          expect(await store.deleteTextBefore(later - 90 * DAY, later)).toBe(1);
          expect(await store.get(recent.id)).toBeUndefined();
          expect((await store.list()).map((r) => r.id)).toEqual([oldAboutOther.id]);
        });

        it("when the text was already deleted, the next run removes the report", async () => {
          const old = await store.add(newReport({ createdAt: cutoff - 1 }));
          expect(await store.deleteTextBefore(cutoff, now)).toBe(1);
          expect(await store.get(old.id)).toEqual({ ...old, messages: [], textDeletedAt: now });

          await store.forgetAccount(reported);
          expect(await store.get(old.id)).toEqual({ ...old, messages: [], textDeletedAt: now, reportedAccountId: null });

          expect(await store.deleteTextBefore(cutoff, now + 60 * 60 * 1000)).toBe(0);
          expect(await store.get(old.id)).toBeUndefined();
        });

        it("a report MADE by a deleted account is never removed: it is about someone else", async () => {
          const old = await store.add(newReport({ createdAt: cutoff - 1 }));
          await store.forgetAccount(reporter);
          expect(await store.deleteTextBefore(cutoff, now)).toBe(1);
          expect(await store.deleteTextBefore(cutoff, now + DAY)).toBe(0);
          expect(await store.get(old.id)).toEqual({
            ...old,
            reporterAccountId: null,
            messages: [],
            textDeletedAt: now,
          });
          expect(await store.countDistinctReportersWithEvidence(reported, 0)).toBe(1);
        });

        it("a report with no text at all, about a deleted account, also waits for the retention period", async () => {
          const empty = await store.add(
            newReport({ messages: [], hasEvidence: false, createdAt: at("2026-11-27T00:00:00Z") }),
          );
          await store.forgetAccount(reported);
          expect(await store.deleteTextBefore(cutoff, now)).toBe(0);
          expect(await store.get(empty.id)).toEqual({ ...empty, reportedAccountId: null });
        });
      });
    });

    describe("deleting the text after the retention period (90 days)", () => {
      const now = at("2026-11-28T03:00:00.000Z");
      const cutoff = now - 90 * DAY; // 2026-08-30T03:00:00Z

      it("deletes the text of reports created before the cutoff, and keeps the rest of the report", async () => {
        const old = await store.add(newReport({ createdAt: cutoff - 1, reason: "sexual" }));
        const atCutoff = await store.add(newReport({ createdAt: cutoff }));
        const recent = await store.add(newReport({ createdAt: at("2026-11-27T00:00:00Z") }));

        expect(await store.deleteTextBefore(cutoff, now)).toBe(1);

        expect(await store.get(old.id)).toEqual({ ...old, messages: [], textDeletedAt: now });
        expect(await store.get(atCutoff.id)).toEqual(atCutoff);
        expect(await store.get(recent.id)).toEqual(recent);
      });

      it("keeps the report's evidence flag, status and reason after the text is gone", async () => {
        const old = await store.add(newReport({ createdAt: at("2026-06-01T00:00:00Z"), priority: false }));
        await store.setStatus(old.id, "actioned");
        await store.deleteTextBefore(cutoff, now);
        const after = await store.get(old.id);
        expect(after?.hasEvidence).toBe(true);
        expect(after?.status).toBe("actioned");
        expect(after?.reason).toBe("harassment");
        expect(after?.unverifiedCount).toBe(1);
        expect(after?.messages).toEqual([]);
        // It is still listed for the admin, without text.
        expect((await store.list("actioned")).map((r) => r.messages)).toEqual([[]]);
      });

      it("counts each report once: running again changes nothing, and keeps the first date", async () => {
        const old = await store.add(newReport({ createdAt: at("2026-06-01T00:00:00Z") }));
        await store.add(newReport({ createdAt: at("2026-07-01T00:00:00Z"), messages: [] }));
        expect(await store.deleteTextBefore(cutoff, now)).toBe(2);
        expect(await store.deleteTextBefore(cutoff, now + DAY)).toBe(0);
        expect((await store.get(old.id))?.textDeletedAt).toBe(now);
      });

      it("hourly runs: a report loses its text in the first run after it turns 90 days old", async () => {
        const created = at("2026-08-30T02:30:00.000Z");
        const report = await store.add(newReport({ createdAt: created }));
        const hour = 60 * 60 * 1000;
        // 2026-11-28 02:00 and 02:30: not yet 90 days. 03:00: just past.
        for (const run of [at("2026-11-28T02:00:00Z"), at("2026-11-28T02:30:00Z")]) {
          expect(await store.deleteTextBefore(run - 90 * DAY, run)).toBe(0);
        }
        const run = at("2026-11-28T02:30:00Z") + hour;
        expect(await store.deleteTextBefore(run - 90 * DAY, run)).toBe(1);
        expect((await store.get(report.id))?.messages).toEqual([]);
        expect((await store.get(report.id))?.textDeletedAt).toBe(run);
      });
    });
  });
}
