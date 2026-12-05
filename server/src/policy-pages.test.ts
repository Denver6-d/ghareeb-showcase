import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { MAX_TEXT_LENGTH } from "./chat.js";
import {
  ACCOUNT_CREATION_LIMIT,
  AFTER_CHAT_WINDOW_MS,
  DEFAULT_INACTIVE_ACCOUNT_MONTHS,
  DEFAULT_REPORT_RETENTION_DAYS,
  REPORT_PURGE_INTERVAL_MS,
  REPORT_RATE_LIMIT,
  SUSPENSION_RULE,
} from "./config.js";
import { accounts, blocks, reportMessages, reports } from "./db/schema.js";
import { MAX_REPORT_MESSAGES } from "./protocol.js";
import { MODERATION_URL } from "./safety/config.js";

// The privacy policy and the terms of use (docs/, published with GitHub Pages) make statements
// about this server. This file ties the ones that can be checked to the code: when a number, a
// table or a column changes, a test here fails until the four pages say the new truth.

const REPOSITORY = new URL("../../", import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, REPOSITORY), "utf8").replaceAll("\r\n", "\n");
/** A page as one line of text, so a sentence wrapped over two lines is still found. */
const page = (path: string): string => read(path).replace(/\s+/g, " ");

const privacyEn = page("docs/privacy.md");
const privacyAr = page("docs/ar/privacy.md");
const termsEn = page("docs/terms.md");
const termsAr = page("docs/ar/terms.md");

const HOUR_MS = 60 * 60 * 1000;
const CONTACT = "ghareebapp6@gmail.com";

describe("the policy pages and the server agree", () => {
  it("reported text: kept for the retention period", () => {
    const days = DEFAULT_REPORT_RETENTION_DAYS;
    expect(privacyEn).toContain(`deleted ${days} days after the report`);
    expect(privacyEn).toContain(`| ${days} days after the report, then deleted automatically |`);
    expect(privacyAr).toContain(`بعد ${days} يومًا من البلاغ`);
    expect(privacyAr).toContain(`| ${days} يومًا بعد البلاغ، ثم يُحذف تلقائيًا |`);
    expect(page("docs/index.md")).toContain(`kept for ${days} days`);
    expect(page("docs/ar/index.md")).toContain(`${days} يومًا`);
  });

  it("a report: at most this many messages", () => {
    expect(privacyEn).toContain(`up to ${MAX_REPORT_MESSAGES} messages`);
    expect(privacyAr).toContain(`حتى ${MAX_REPORT_MESSAGES} رسالة`);
  });

  it("after a chat: how long it can still be reported or blocked", () => {
    const minutes = AFTER_CHAT_WINDOW_MS / 60_000;
    for (const text of [privacyEn, termsEn]) expect(text).toContain(`for ${minutes} minutes after it ends`);
    for (const text of [privacyAr, termsAr]) expect(text).toContain(`لمدة ${minutes} دقائق بعد انتهائها`);
  });

  it("account creation: the limit per IP address", () => {
    expect(ACCOUNT_CREATION_LIMIT.windowMs).toBe(HOUR_MS);
    expect(privacyEn).toContain(`(${ACCOUNT_CREATION_LIMIT.max} per hour)`);
    expect(privacyAr).toContain(`(${ACCOUNT_CREATION_LIMIT.max} في الساعة)`);
  });

  it("messages: the length limit", () => {
    expect(termsEn).toContain(`up to ${MAX_TEXT_LENGTH} characters`);
    expect(termsAr).toContain(`حتى ${MAX_TEXT_LENGTH} حرف`);
  });

  it("reports: the daily limit", () => {
    expect(REPORT_RATE_LIMIT.windowMs).toBe(24 * HOUR_MS);
    expect(termsEn).toContain(`up to ${REPORT_RATE_LIMIT.max} reports a day`);
    expect(termsAr).toContain(`حتى ${REPORT_RATE_LIMIT.max} بلاغات في اليوم`);
  });

  it("automatic suspension: how many reporters, in how long", () => {
    const hours = SUSPENSION_RULE.windowMs / HOUR_MS;
    const people = SUSPENSION_RULE.distinctReporters;
    expect(termsEn).toContain(`when ${people} different people report it within ${hours} hours`);
    expect(termsAr).toContain(`إذا بلّغ عنه ${people} أشخاص مختلفين خلال ${hours} ساعة`);
  });

  it("the moderation service is OpenAI's, and the pages name it", () => {
    expect(new URL(MODERATION_URL).hostname).toBe("api.openai.com");
    for (const text of [privacyEn, privacyAr, termsEn, termsAr]) expect(text).toContain("OpenAI Moderation API");
  });

  it("the server runs in Frankfurt, as the privacy policy says", () => {
    expect(read("render.yaml")).toMatch(/^ {4}region: frankfurt$/m);
    expect(privacyEn).toContain("runs the server, in Frankfurt, Germany (EU)");
    expect(privacyAr).toContain("تشغّل الخادم، في فرانكفورت بألمانيا");
  });

  it("the database holds exactly the tables and columns the privacy policy lists", () => {
    // A new table or column is new stored data: add it to "What our server stores" in
    // docs/privacy.md and docs/ar/privacy.md, then update this list.
    const columns = (table: Parameters<typeof getTableConfig>[0]): string[] =>
      getTableConfig(table).columns.map((column) => column.name);
    expect(columns(accounts)).toEqual([
      "id",
      "token_hash",
      "created_at",
      "thanks_count",
      "suspended",
      "suspended_at",
      "last_seen_at",
    ]);
    expect(columns(blocks)).toEqual(["blocker_id", "blocked_id", "created_at"]);
    expect(columns(reports)).toEqual([
      "id",
      "reported_account_id",
      "reporter_account_id",
      "chat_id",
      "reason",
      "status",
      "unverified_count",
      "has_evidence",
      "priority",
      "created_at",
      "text_deleted_at",
    ]);
    expect(columns(reportMessages)).toEqual(["report_id", "position", "message_id", "from_side", "text"]);
    expect(privacyEn).toContain("a database with four kinds of records and nothing else");
  });
});

describe("the policy pages and account deletion agree with the app and the database", () => {
  const strings = (language: "en" | "ar"): Record<string, string> =>
    JSON.parse(read(`app/lib/l10n/app_${language}.arb`)) as Record<string, string>;
  const en = strings("en");
  const ar = strings("ar");

  it("name the tab and the button exactly as the app does", () => {
    expect(en["navAccount"]).toBe("Account");
    expect(en["deleteAccount"]).toBe("Delete my account");
    expect(privacyEn).toContain(`open the **${en["navAccount"]}** tab and choose **${en["deleteAccount"]}**`);
    expect(termsEn).toContain(`${en["navAccount"]} tab, **${en["deleteAccount"]}**`);
    expect(privacyAr).toContain(`تبويب **«${ar["navAccount"]}»** واختر **«${ar["deleteAccount"]}»**`);
    expect(termsAr).toContain(`تبويب «${ar["navAccount"]}»، ثم **«${ar["deleteAccount"]}»**`);
  });

  it("no page still says that the app cannot delete an account or does not show its id", () => {
    for (const text of [privacyEn, termsEn]) {
      expect(text).not.toMatch(/no "delete my account" button/i);
      expect(text).not.toContain("does not show you your account id");
    }
    for (const text of [privacyAr, termsAr]) {
      expect(text).not.toContain("ليس في التطبيق زر");
      expect(text).not.toContain("لا يعرض لك معرّف حسابك");
    }
  });

  it("the app's confirmation and the policy give the same period for reports about a deleted account", () => {
    const days = String(DEFAULT_REPORT_RETENTION_DAYS);
    expect(en["deleteAccountBody"]).toContain(`${days} days old`);
    expect(ar["deleteAccountBody"]).toContain(`${days} يومًا`);
    expect(privacyEn).toContain(`A report **about you** stays, with its messages, until ${days} days after the report.`);
    expect(privacyAr).toContain(`البلاغ **المقدَّم عنك** يبقى، ومعه رسائله، حتى ${days} يومًا بعد البلاغ.`);
    expect(termsEn).toContain(`until ${days} days after each report`);
    expect(termsAr).toContain(`حتى ${days} يومًا بعد كل بلاغ`);
  });

  it("the database does what the pages say when an account row is deleted", () => {
    // Blocks go with the account; reports stay and lose its id.
    const actions = (table: Parameters<typeof getTableConfig>[0]): Record<string, string | undefined> =>
      Object.fromEntries(
        getTableConfig(table).foreignKeys.map((key) => [key.reference().columns[0]?.name ?? "", key.onDelete]),
      );
    expect(actions(blocks)).toEqual({ blocker_id: "cascade", blocked_id: "cascade" });
    expect(actions(reports)).toEqual({ reported_account_id: "set null", reporter_account_id: "set null" });
    expect(actions(reportMessages)).toEqual({ report_id: "cascade" });
    expect(privacyEn).toContain("A block is deleted when either of the two accounts is deleted.");
    expect(privacyEn).toContain("Your account id is removed from it.");
  });

  it("the address to write to is the one the app opens", () => {
    expect(read("app/lib/legal_pages.dart")).toContain(`const supportEmail = '${CONTACT}';`);
  });

  it("say that the code is published except the moderation word lists", () => {
    expect(privacyEn).toContain("The code is published, except the lists of words used for moderation.");
    expect(privacyAr).toContain("والشيفرة منشورة، ما عدا قوائم الكلمات المستخدمة في الإشراف على المحتوى.");
    expect(privacyEn).not.toContain("which is public");
    expect(page("docs/index.md")).toContain("published, except the lists of words used for moderation");
  });
});

describe("the policy pages and the cleanup of unused accounts agree", () => {
  const months = DEFAULT_INACTIVE_ACCOUNT_MONTHS;

  it("state the period after which an unused account is deleted", () => {
    expect(privacyEn).toContain(`An account that is not used for ${months} months is deleted automatically.`);
    expect(privacyEn).toContain(`an account that has not signed in for ${months} months is deleted automatically`);
    expect(privacyEn).toContain(`or until ${months} months after your last sign-in, when the account is deleted automatically |`);
    expect(privacyEn).toContain(`It is deleted automatically ${months} months after your last sign-in.`);
    expect(termsEn).toContain(`An account that has not been used for ${months} months is deleted automatically`);

    expect(privacyAr).toContain(`والحساب الذي لا يُستخدم ${months} شهرًا يُحذف تلقائيًا.`);
    expect(privacyAr).toContain(`الحساب الذي لم يُدخَل إليه منذ ${months} شهرًا يُحذف تلقائيًا`);
    expect(privacyAr).toContain(`أو حتى ${months} شهرًا بعد آخر دخول لك، وعندها يُحذف الحساب تلقائيًا |`);
    expect(privacyAr).toContain(`ويُحذف تلقائيًا بعد ${months} شهرًا من آخر دخول لك.`);
    expect(termsAr).toContain(`الحساب الذي لا يُستخدم ${months} شهرًا يُحذف تلقائيًا`);
  });

  it("say the server checks every hour, which is how often the job runs", () => {
    expect(REPORT_PURGE_INTERVAL_MS).toBe(60 * 60 * 1000);
    expect(privacyEn).toContain("The server checks every hour");
    expect(privacyAr).toContain("يتحقق الخادم كل ساعة");
  });

  it("no page still says that unused accounts are kept for ever", () => {
    for (const text of [privacyEn, termsEn]) {
      expect(text).not.toContain("are not deleted automatically");
      expect(text).not.toContain("old accounts are not deleted");
    }
    for (const text of [privacyAr, termsAr]) {
      expect(text).not.toContain("الحسابات التي لم تعد تُستخدم لا");
      expect(text).not.toContain("الحسابات القديمة لا تُحذف");
    }
  });

  it("the last sign-in is stored as a day, which is what the policy says it is used for", () => {
    const lastSeen = getTableConfig(accounts).columns.find((column) => column.name === "last_seen_at");
    expect(lastSeen?.getSQLType()).toBe("date");
    expect(privacyEn).toContain("to delete accounts that are no longer used");
    expect(privacyAr).toContain("حذف الحسابات التي لم تعد تُستخدم");
  });
});

describe("the web page for deleting an account", () => {
  const deleteEn = page("docs/delete-account.md");
  const deleteAr = page("docs/ar/delete-account.md");
  const strings = (language: "en" | "ar"): Record<string, string> =>
    JSON.parse(read(`app/lib/l10n/app_${language}.arb`)) as Record<string, string>;

  it("has a permanent address in each language, and links to the other one", () => {
    expect(read("docs/delete-account.md")).toContain("\npermalink: /delete-account/\n");
    expect(read("docs/ar/delete-account.md")).toContain("\npermalink: /ar/delete-account/\n");
    expect(read("docs/delete-account.md")).toContain("]({{ '/ar/delete-account/' | relative_url }})");
    expect(read("docs/ar/delete-account.md")).toContain("]({{ '/delete-account/' | relative_url }})");
    expect(page("docs/index.md")).toContain("{{ '/delete-account/' | relative_url }}");
    expect(page("docs/ar/index.md")).toContain("{{ '/ar/delete-account/' | relative_url }}");
  });

  it("names the app, the steps with the app's own labels, and the address to write to", () => {
    const en = strings("en");
    const ar = strings("ar");
    expect(deleteEn).toContain("**Ghareeb**");
    expect(deleteEn).toContain(`Open the **${en["navAccount"]}** tab.`);
    expect(deleteEn).toContain(`Choose **${en["deleteAccount"]}**, and confirm.`);
    expect(deleteEn).toContain(`**${en["navChats"]}** tab in the app and choose **${en["deleteAll"]}**`);
    expect(deleteAr).toContain("**غريب**");
    expect(deleteAr).toContain(`افتح تبويب **«${ar["navAccount"]}»**.`);
    expect(deleteAr).toContain(`اختر **«${ar["deleteAccount"]}»**، ثم أكّد.`);
    expect(deleteAr).toContain(`تبويب **«${ar["navChats"]}»** في التطبيق واختر **«${ar["deleteAll"]}»**`);
    for (const text of [deleteEn, deleteAr]) expect(text).toContain(`mailto:${CONTACT}`);
  });

  it("gives the same periods as the code: reports, unused accounts, the server's memory", () => {
    const days = DEFAULT_REPORT_RETENTION_DAYS;
    const months = DEFAULT_INACTIVE_ACCOUNT_MONTHS;
    const minutes = AFTER_CHAT_WINDOW_MS / 60_000;
    expect(deleteEn).toContain(`until ${days} days after the report. Then the whole report is deleted.`);
    expect(deleteEn).toContain(`The messages in it are deleted ${days} days after the report.`);
    expect(deleteEn).toContain(`every account is deleted ${months} months after its last sign-in`);
    expect(deleteEn).toContain(`For up to ${minutes} minutes`);
    expect(deleteAr).toContain(`حتى ${days} يومًا بعد البلاغ. ثم يُحذف البلاغ كله.`);
    expect(deleteAr).toContain(`وتُحذف الرسائل التي فيه بعد ${days} يومًا من البلاغ.`);
    expect(deleteAr).toContain(`كل حساب يُحذف بعد ${months} شهرًا من آخر دخول إليه`);
    expect(deleteAr).toContain(`لمدة ${minutes} دقائق على الأكثر`);
  });

  it("lists every column of the account record as deleted", () => {
    // If a column is added to accounts, say on this page (both languages) that it is deleted.
    expect(getTableConfig(accounts).columns.map((column) => column.name)).toEqual([
      "id",
      "token_hash",
      "created_at",
      "thanks_count",
      "suspended",
      "suspended_at",
      "last_seen_at",
    ]);
    expect(deleteEn).toContain(
      "the random account id, the hash of your token, the date the account was created, the date of your last sign-in, your thanks count and any suspension",
    );
  });
});

describe("the child safety standards page", () => {
  const safetyEn = page("docs/child-safety.md");
  const safetyAr = page("docs/ar/child-safety.md");
  const strings = (language: "en" | "ar"): Record<string, string> =>
    JSON.parse(read(`app/lib/l10n/app_${language}.arb`)) as Record<string, string>;

  it("has a permanent address in each language, names the app, and is linked from the terms", () => {
    expect(read("docs/child-safety.md")).toContain("\npermalink: /child-safety/\n");
    expect(read("docs/ar/child-safety.md")).toContain("\npermalink: /ar/child-safety/\n");
    expect(safetyEn).toContain("**Ghareeb**");
    expect(safetyAr).toContain("**غريب**");
    expect(termsEn).toContain("{{ '/child-safety/' | relative_url }}");
    expect(termsAr).toContain("{{ '/ar/child-safety/' | relative_url }}");
  });

  it("forbids child sexual abuse and exploitation by name, in the page and in the terms", () => {
    for (const text of [safetyEn, termsEn]) expect(text).toContain("Child sexual abuse and exploitation (CSAE)");
    for (const text of [safetyAr, termsAr]) expect(text).toContain("الاعتداء الجنسي على الأطفال واستغلالهم (CSAE)");
    expect(safetyEn).toContain("child sexual abuse material (CSAM)");
    expect(safetyAr).toContain("مواد الاعتداء الجنسي على الأطفال (CSAM)");
  });

  it("describes the report with the app's own labels and the code's own numbers", () => {
    const en = strings("en");
    const ar = strings("ar");
    const minutes = AFTER_CHAT_WINDOW_MS / 60_000;
    expect(safetyEn).toContain(`for ${minutes} minutes after it ends`);
    expect(safetyEn).toContain(`Open **${en["moreOptions"]}**.`);
    expect(safetyEn).toContain(`Choose **${en["reportThisChat"]}**.`);
    expect(safetyEn).toContain(`use **${en["reasonMinor"]}** or **${en["reasonSexual"]}**`);
    expect(safetyEn).toContain(`a **${en["contactUs"]}** button in the ${en["navAccount"]} tab`);
    expect(safetyEn).toContain(`kept for ${DEFAULT_REPORT_RETENTION_DAYS} days as evidence`);
    expect(safetyAr).toContain(`لمدة ${minutes} دقائق بعد انتهائها`);
    expect(safetyAr).toContain(`افتح **«${ar["moreOptions"]}»**.`);
    expect(safetyAr).toContain(`اختر **«${ar["reportThisChat"]}»**.`);
    expect(safetyAr).toContain(`استخدم **«${ar["reasonMinor"]}»** أو **«${ar["reasonSexual"]}»**`);
    expect(safetyAr).toContain(`زر **«${ar["contactUs"]}»** في تبويب «${ar["navAccount"]}»`);
    expect(safetyAr).toContain(`${DEFAULT_REPORT_RETENTION_DAYS} يومًا كدليل`);
    for (const text of [safetyEn, safetyAr]) expect(text).toContain(`mailto:${CONTACT}`);
  });

  it("the moderation service really checks for sexual content involving minors, with no exemption", async () => {
    const { BLOCK_THRESHOLDS, NEVER_EXEMPT } = await import("./safety/config.js");
    expect(BLOCK_THRESHOLDS["sexual/minors"]).toBeGreaterThan(0);
    expect(BLOCK_THRESHOLDS["sexual/minors"]).toBeLessThanOrEqual(0.5);
    expect(NEVER_EXEMPT).toContain("sexual/minors");
    expect(safetyEn).toContain("Sexual content that involves minors is one of the things the service checks for");
  });

  it("the app is text only, as the page says: the protocol has no way to send anything else", () => {
    const protocol = read("server/src/protocol.ts");
    // send_message carries text and ids, and nothing else.
    expect(protocol).toMatch(/const sendMessageSchema = z\.object\(\{\s*type: z\.literal\("send_message"\),\s*chatId: id,\s*clientMessageId: id,\s*text: z\.string\(\),\s*\}\);/);
    expect(safetyEn).toContain("No images, videos, voice messages or files can be sent in Ghareeb, and links are refused.");
  });
});

describe("every policy page", () => {
  const pages = [
    { path: "docs/privacy.md", lang: "en", permalink: "/privacy/", alternate: "/ar/privacy/" },
    { path: "docs/terms.md", lang: "en", permalink: "/terms/", alternate: "/ar/terms/" },
    { path: "docs/ar/privacy.md", lang: "ar", permalink: "/ar/privacy/", alternate: "/privacy/" },
    { path: "docs/ar/terms.md", lang: "ar", permalink: "/ar/terms/", alternate: "/terms/" },
  ];

  it.each(pages)("$path: permanent address, language, other language, date and contact", (entry) => {
    const text = read(entry.path);
    const frontMatter = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? "";
    expect(frontMatter).toContain(`permalink: ${entry.permalink}`);
    expect(frontMatter).toContain(`lang: ${entry.lang}`);
    expect(frontMatter).toContain(`alternate: ${entry.alternate}`);
    // A visible link to the same page in the other language, and the effective date.
    expect(text).toContain(`]({{ '${entry.alternate}' | relative_url }})`);
    expect(text).toMatch(entry.lang === "en" ? /^Effective date: \d{1,2} \w+ \d{4} · /m : /^تاريخ السريان: \d{1,2} \S+ \d{4} · /m);
    expect(text).toContain(`mailto:${CONTACT}`);
  });

  it("the two languages carry the same effective date", () => {
    const day = (path: string): string => /^(?:Effective date|تاريخ السريان): (\d{1,2}) \S+ (\d{4})/m.exec(read(path))!.slice(1).join(" ");
    expect(day("docs/privacy.md")).toBe(day("docs/ar/privacy.md"));
    expect(day("docs/terms.md")).toBe(day("docs/ar/terms.md"));
  });
});
