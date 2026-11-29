import { describe, expect, it } from "vitest";
import { InMemoryBlockStore } from "./blocks.js";
import { loadConfig } from "./config.js";
import { InMemoryReportStore, type NewReport } from "./reports.js";
import { MessageSeals } from "./seals.js";

const WINDOW = 10 * 60 * 1000;
const CHAT = "chat-1";
const ALI = "account-ali";
const SARA = "account-sara";

describe("MessageSeals", () => {
  it("verifies a message and tells which member sent it", () => {
    const seals = new MessageSeals(WINDOW);
    seals.seal(CHAT, "m1", ALI, "مرحبا");
    seals.seal(CHAT, "m2", SARA, "هلا بيك");
    expect(seals.verify(CHAT, "m1", "مرحبا", [SARA, ALI], 0)).toBe(ALI);
    expect(seals.verify(CHAT, "m2", "هلا بيك", [SARA, ALI], 0)).toBe(SARA);
  });

  it("refuses a changed text, even by one character or a space", () => {
    const seals = new MessageSeals(WINDOW);
    seals.seal(CHAT, "m1", ALI, "مرحبا");
    expect(seals.verify(CHAT, "m1", "مرحبا!", [ALI, SARA], 0)).toBeNull();
    expect(seals.verify(CHAT, "m1", "مرحبا ", [ALI, SARA], 0)).toBeNull();
    expect(seals.verify(CHAT, "m1", "مَرحبا", [ALI, SARA], 0)).toBeNull();
  });

  it("refuses an unknown message, a message from another chat, and a wrong sender", () => {
    const seals = new MessageSeals(WINDOW);
    seals.seal(CHAT, "m1", ALI, "مرحبا");
    seals.seal("chat-2", "m2", ALI, "مرحبا");
    expect(seals.verify(CHAT, "nope", "مرحبا", [ALI, SARA], 0)).toBeNull();
    expect(seals.verify(CHAT, "m2", "مرحبا", [ALI, SARA], 0)).toBeNull();
    expect(seals.verify(CHAT, "m1", "مرحبا", [SARA, "someone-else"], 0)).toBeNull();
  });

  it("cannot be verified by another server start (the secret is random per instance)", () => {
    const first = new MessageSeals(WINDOW);
    first.seal(CHAT, "m1", ALI, "مرحبا");
    const second = new MessageSeals(WINDOW);
    second.seal(CHAT, "m1", ALI, "نص اخر");
    expect(second.verify(CHAT, "m1", "مرحبا", [ALI], 0)).toBeNull();
  });

  it("keeps an active chat's seals, and an ended chat's for the window only", () => {
    const seals = new MessageSeals(WINDOW);
    seals.seal(CHAT, "m1", ALI, "مرحبا");
    seals.prune(10 * WINDOW);
    expect(seals.verify(CHAT, "m1", "مرحبا", [ALI], 10 * WINDOW)).toBe(ALI);

    seals.chatEnded(CHAT, 1_000);
    expect(seals.verify(CHAT, "m1", "مرحبا", [ALI], 1_000 + WINDOW)).toBe(ALI);
    expect(seals.verify(CHAT, "m1", "مرحبا", [ALI], 1_000 + WINDOW + 1)).toBeNull();

    seals.prune(1_000 + WINDOW);
    expect(seals.size).toBe(1);
    seals.prune(1_000 + WINDOW + 1);
    expect(seals.size).toBe(0);
  });

  it("never holds the message text", () => {
    const seals = new MessageSeals(WINDOW);
    seals.seal(CHAT, "m1", ALI, "سر خاص جدا");
    const dump = JSON.stringify(Object.values(seals), (_key, value: unknown) =>
      value instanceof Map ? [...value.entries()] : value instanceof Set ? [...value] : value,
    );
    expect(dump).not.toContain("سر خاص جدا");
    expect(dump).toContain("m1");
  });
});

function newReport(overrides: Partial<NewReport> = {}): NewReport {
  return {
    reportedAccountId: ALI,
    reporterAccountId: SARA,
    chatId: CHAT,
    reason: "harassment",
    messages: [{ messageId: "m1", from: "reported", text: "نص" }],
    unverifiedCount: 0,
    hasEvidence: true,
    priority: false,
    createdAt: 1_000,
    ...overrides,
  };
}

describe("InMemoryReportStore", () => {
  it("counts different reporters, not reports", async () => {
    const store = new InMemoryReportStore();
    for (const chatId of ["c1", "c2", "c3"]) await store.add(newReport({ chatId, reporterAccountId: SARA }));
    expect(await store.countDistinctReportersWithEvidence(ALI, 0)).toBe(1);

    await store.add(newReport({ reporterAccountId: "account-omar" }));
    await store.add(newReport({ reporterAccountId: "account-huda" }));
    expect(await store.countDistinctReportersWithEvidence(ALI, 0)).toBe(3);
    expect(await store.countDistinctReportersWithEvidence(SARA, 0)).toBe(0);
  });

  it("counts only reports with evidence", async () => {
    const store = new InMemoryReportStore();
    for (const reporter of ["r1", "r2", "r3"]) {
      await store.add(newReport({ reporterAccountId: reporter, messages: [], hasEvidence: false }));
    }
    expect(await store.countDistinctReportersWithEvidence(ALI, 0)).toBe(0);
    await store.add(newReport({ reporterAccountId: "r4" }));
    expect(await store.countDistinctReportersWithEvidence(ALI, 0)).toBe(1);
  });

  it("keeps hasEvidence after the text is deleted", async () => {
    const store = new InMemoryReportStore();
    const report = await store.add(newReport({ createdAt: 1 }));
    await store.deleteTextBefore(10, 20);
    expect((await store.get(report.id))?.hasEvidence).toBe(true);
    expect(await store.countDistinctReportersWithEvidence(ALI, 0)).toBe(1);
  });

  it("lists priority reports first, then newest first", async () => {
    const store = new InMemoryReportStore();
    const oldPriority = await store.add(newReport({ createdAt: 1, chatId: "c1", priority: true }));
    const newest = await store.add(newReport({ createdAt: 3, chatId: "c2" }));
    const middle = await store.add(newReport({ createdAt: 2, chatId: "c3" }));
    expect((await store.list("open")).map((r) => r.id)).toEqual([oldPriority.id, newest.id, middle.id]);
  });

  it("counts only reports since the given time", async () => {
    const store = new InMemoryReportStore();
    await store.add(newReport({ reporterAccountId: "old", createdAt: 100 }));
    await store.add(newReport({ reporterAccountId: "new", createdAt: 5_000 }));
    expect(await store.countDistinctReportersWithEvidence(ALI, 1_000)).toBe(1);
  });

  it("knows whether an account already reported a chat", async () => {
    const store = new InMemoryReportStore();
    await store.add(newReport());
    expect(await store.hasReport(SARA, CHAT)).toBe(true);
    expect(await store.hasReport(SARA, "other-chat")).toBe(false);
    expect(await store.hasReport(ALI, CHAT)).toBe(false);
  });

  it("starts open, lists by status newest first, and changes status", async () => {
    const store = new InMemoryReportStore();
    const older = await store.add(newReport({ createdAt: 1 }));
    const newer = await store.add(newReport({ createdAt: 2, chatId: "c2" }));
    expect(older.status).toBe("open");
    expect((await store.list("open")).map((r) => r.id)).toEqual([newer.id, older.id]);

    await store.setStatus(older.id, "dismissed");
    expect((await store.list("open")).map((r) => r.id)).toEqual([newer.id]);
    expect((await store.list("dismissed")).map((r) => r.id)).toEqual([older.id]);
    expect(await store.list()).toHaveLength(2);
    expect(await store.setStatus("nope", "actioned")).toBeUndefined();
  });

  it("deletes the text after the retention period and keeps the rest of the record", async () => {
    const store = new InMemoryReportStore();
    const old = await store.add(newReport({ createdAt: 1_000 }));
    const recent = await store.add(newReport({ createdAt: 9_000, chatId: "c2" }));

    expect(await store.deleteTextBefore(5_000, 10_000)).toBe(1);
    const purged = await store.get(old.id);
    expect(purged?.messages).toEqual([]);
    expect(purged?.textDeletedAt).toBe(10_000);
    expect(purged?.reason).toBe("harassment");
    expect(purged?.reportedAccountId).toBe(ALI);
    expect((await store.get(recent.id))?.messages).toHaveLength(1);
    // Running it again changes nothing.
    expect(await store.deleteTextBefore(5_000, 20_000)).toBe(0);
    expect(JSON.stringify(store.snapshot())).not.toContain('"text":"نص","messageId":"m1"');
  });
});

describe("InMemoryBlockStore", () => {
  it("a block works in both directions", () => {
    const blocks = new InMemoryBlockStore();
    expect(blocks.isBlocked(ALI, SARA)).toBe(false);
    blocks.block(ALI, SARA);
    blocks.block(ALI, SARA);
    expect(blocks.isBlocked(ALI, SARA)).toBe(true);
    expect(blocks.isBlocked(SARA, ALI)).toBe(true);
    expect(blocks.isBlocked(ALI, "account-omar")).toBe(false);
  });
});

describe("loadConfig: admin and retention", () => {
  const token = "t".repeat(32);

  it("reads ADMIN_TOKEN and REPORT_RETENTION_DAYS", () => {
    const config = loadConfig({ ADMIN_TOKEN: ` ${token} `, REPORT_RETENTION_DAYS: "30" });
    expect(config.adminToken).toBe(token);
    expect(config.reportRetentionDays).toBe(30);
  });

  it("an empty ADMIN_TOKEN means no admin routes", () => {
    expect(loadConfig({ ADMIN_TOKEN: "  " }).adminToken).toBeUndefined();
  });

  it("refuses a short ADMIN_TOKEN without printing it", () => {
    let message = "";
    try {
      loadConfig({ ADMIN_TOKEN: "short-secret" });
    } catch (err) {
      message = String(err);
    }
    expect(message).toContain("ADMIN_TOKEN");
    expect(message).not.toContain("short-secret");
  });

  it("refuses a bad REPORT_RETENTION_DAYS", () => {
    for (const value of ["0", "-1", "abc", "1.5", "99999"]) {
      expect(() => loadConfig({ REPORT_RETENTION_DAYS: value }), value).toThrow("REPORT_RETENTION_DAYS");
    }
  });
});
