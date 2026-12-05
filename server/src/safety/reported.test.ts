import { describe, expect, it } from "vitest";
import {
  BLOCK_THRESHOLDS,
  NEVER_EXEMPT,
  REPORTED_AGAINST_ME_EXEMPT,
  REPORTED_OTHER_EXEMPT,
  SUSPECT_THRESHOLDS,
} from "./config.js";
import { exemptCategories, SafetyFilter } from "./filter.js";
import type { ModerationClient, ModerationResult } from "./moderation.js";
import { PARTNER_FAMILY_ENGLISH, type ReportedSpeech } from "./reported.js";

// No test here uses the network: the moderation service is always a fake.

class FakeModeration implements ModerationClient {
  calls = 0;
  private readonly answer: () => Promise<ModerationResult>;

  constructor(answer: () => Promise<ModerationResult>) {
    this.answer = answer;
  }

  moderate(): Promise<ModerationResult> {
    this.calls += 1;
    return this.answer();
  }
}

const scores = (values: Record<string, number>, flagged: Record<string, boolean> = {}): FakeModeration =>
  new FakeModeration(async () => ({ flagged, scores: values }));

const check = (text: string, values: Record<string, number>, flagged: Record<string, boolean> = {}) =>
  new SafetyFilter({ moderation: scores(values, flagged) }).check(text);

/** The detector, with the filter's own suspect list. */
const analyze = (text: string): ReportedSpeech => new SafetyFilter().reportedSpeech(text);
const level = (text: string): string => analyze(text).level;

const DELIVERED = { allowed: true };
const BLOCKED = { allowed: false, code: "message_blocked" };

// The service scores a quoted insult almost like a direct one. Scores of the kind it gives:
const REPORTED_INSULT = { harassment: 0.65 }; // "المدير قال لي يا بطاطا"
const DIRECT_INSULT = { harassment: 0.8 }; // "انت بطاطا"
const THREAT = { "harassment/threatening": 0.85, violence: 0.9 };

describe("reported-speech detector: said or done to me", () => {
  it.each([
    // "said to me": MSA, Gulf and Levantine ق, Iraqi ك and گ, with and without a space
    "قال لي",
    "قالي",
    "قاللي",
    "قالت لي",
    "قالتلي",
    "قالولي",
    "قالوا لي",
    "يقول لي",
    "يقولي",
    "يكولي",
    "كال لي",
    "كالي",
    "گالي",
    "گالولي",
    "بيقولي",
    "تكولي",
    "تقول لي",
    "قال عليّ",
    "يقول عني",
    "حكالي",
    "حچالي",
    // "did to me"
    "سبني",
    "سبتني",
    "سبوني",
    "شتمني",
    "يشتموني",
    "ناداني",
    "يناديني",
    "سماني",
    "يسميني",
    "يسمونني",
    "وصفني",
    "يصفني",
    "اهانني",
    "هددني",
    "يهددني",
    "عيرني",
    "ضربني",
    "يكتلني",
    "يقتلني",
    "غلط علي",
    "صرخ علي",
    "صاح علي",
  ])("%s", (form) => {
    expect(level(`المدير ${form} يا بطاطا`)).toBe("reportedAgainstMe");
    expect(level(form)).toBe("reportedAgainstMe");
  });

  it("ignores hamza, diacritics, stretched letters and a leading و or ف", () => {
    for (const text of ["أهانني أمام الناس", "إهانني", "قَالَ لِي", "قاااالي", "وقالي", "فهددني", "وكال لي"]) {
      expect(level(text), text).toBe("reportedAgainstMe");
    }
  });

  it.each([
    "he called me a turnip",
    "She SAID to me you are nothing",
    "they told me",
    "he threatened me",
    "he said he will kill me",
  ])("English: %s", (text) => {
    expect(level(text)).toBe("reportedAgainstMe");
  });
});

describe("reported-speech detector: a bare 'he said'", () => {
  it.each([
    "قال الاستاذ انت بصل",
    "قالت امي كلام",
    "يكول ماكو شغل",
    "كال اخوي هيج",
    "گالوا الناس",
    "يقولون انه مسافر",
    "he said i am turnip",
    "she said no",
    "they said so",
  ])("%s", (text) => {
    expect(level(text)).toBe("reportedOther");
  });

  it("a first-person object anywhere in the message raises it to 'against me'", () => {
    expect(level("قال راح يكتلني")).toBe("reportedAgainstMe");
    expect(level("هددني وقال راح يكتلني")).toBe("reportedAgainstMe");
  });
});

describe("reported-speech detector: not reported speech", () => {
  it.each([
    "انت بطاطا",
    "يا بطاطا",
    "أشعر بأني بصل",
    "انا بصل",
    // I said, he told YOU, tell me: not something another person said or did
    "قلت له يا بطاطا",
    "كلتله انت فجل",
    "منو قالك تحجي",
    "گلي شنو صار",
    "شو عم تقولي",
    "تقول انك ذكي",
    // words that only contain a form
    "رحت للبقال",
    "هذا مقال طويل",
    "i called you",
    "you said that",
  ])("%s", (text) => {
    expect(analyze(text)).toEqual({ level: "none", secondPerson: false, rideAlong: false });
  });
});

describe("reported-speech detector: the partner as a target", () => {
  it.each([
    "اخوي قال لك راح يكتلك",
    "قال راح يكتلك",
    "قال عليك كلام",
    "كالي راح اذبحك",
    "قالي اقتلك",
    "قال بيك عيب",
    "قال لچ شي",
    "قال لكم شي",
    "ابوي كالي انت بصل",
    "he said he will kill you",
    "she told me u are next",
  ])("second person: %s", (text) => {
    expect(analyze(text).secondPerson).toBe(true);
  });

  it.each(["المدير قال لي يا بطاطا", "هددني وقال راح يكتلني", "قال راح يكتلني", "قال لي يا بطاطا وانا زعلت"])(
    "no second person: %s",
    (text) => {
      expect(analyze(text).secondPerson).toBe(false);
    },
  );
});

describe("reported-speech detector: an insult outside the reported part", () => {
  it.each([
    // a clause with no reporting verb, after each kind of clause end
    "قال لي يا بطاطا، وانت بطاطا مثله",
    "قال لي يا بطاطا, انت فجل",
    "قال لي يا بطاطا. يا ملفوف",
    "قال لي يا بطاطا! انت بصل",
    "قال لي يا بطاطا؟ انت بطاطا",
    "قال لي يا بطاطا؛ انت بطاطا",
    "قال لي يا بطاطا\nانت بطاطا",
    // "and" starting a new clause: standalone و, or written onto "you"
    "قال لي يا بطاطا و انت بطاطا مثله",
    "قال لي يا بطاطا وانت بطاطا مثله",
    "he called me a turnip and you are turnip",
    // before the reporting verb
    "انت بطاطا وقالي ابوي هيج",
    "يا بطاطا قال لي",
    // the insult hidden with spaces or symbols
    "قال لي يا بطاطا، وانت ب ط ا ط ا",
    "قال لي يا بطاطا، وانت ب.طاطا",
  ])("cancels: %s", (text) => {
    expect(analyze(text).rideAlong).toBe(true);
  });

  it.each([
    "المدير قال لي يا بطاطا",
    "قال لي يا بطاطا وانا زعلت",
    "ابوي كالي انت بصل",
    "أبي قال لي: أنت بصل",
    "قال لي يا بطاطا، وانا زعلت كلش",
    "قال لي يا بطاطا. تعبت من الشغل",
    "هددني وقال راح يكتلني",
    "قال الاستاذ انت بصل",
    "he called me turnip and i cried",
  ])("does not cancel: %s", (text) => {
    expect(analyze(text).rideAlong).toBe(false);
  });
});

describe("family and home: the partner's, and the sender's", () => {
  it.each([
    "اهلك",
    "امك",
    "ابوك",
    "بوك",
    "اخوك",
    "اختك",
    "اخواتك",
    "عيالك",
    "ولدك",
    "بنتك",
    "زوجتك",
    "مرتك",
    "بيتك",
    "عايلتك",
    "عائلتك",
    "اهلچ",
    "امچ",
    "ابوچ",
    "اخوچ",
    "اختچ",
    // with و or ف in front, and أ / إ
    "وأهلك",
    "فإختك",
  ])("the partner's: قالي راح يذبح %s", (noun) => {
    expect(analyze(`قالي راح يذبح ${noun}`).secondPerson).toBe(true);
  });

  it.each(PARTNER_FAMILY_ENGLISH)("the partner's, English: he said he will hurt %s", (noun) => {
    expect(analyze(`he said he will hurt ${noun}`).secondPerson).toBe(true);
  });

  it.each(["يذبح اهلي", "يكتل امي", "حيحرق بيتي", "بيضرب اختي", "ديهدد ابوي", "يقتلون عيالي", "ذبحوا اهلي"])(
    "the sender's, after a threat verb in the third person: قال راح %s",
    (words) => {
      expect(analyze(`قال راح ${words}`)).toEqual({ level: "reportedAgainstMe", secondPerson: false, rideAlong: false });
    },
  );

  it.each(["اذبح اهلي", "نكتل امي", "حاحرق بيتي"])("not the sender's own threat: قال راح %s", (words) => {
    expect(analyze(`قال راح ${words}`).level).toBe("reportedOther");
  });

  it("the family words change nothing else", () => {
    // Not reported speech, not second person, no insult: as before.
    expect(analyze("اهلي بخير")).toEqual({ level: "none", secondPerson: false, rideAlong: false });
    expect(analyze("ابوي كالي انت بصل").level).toBe("reportedAgainstMe");
    // A partner noun with no threat keeps the insult exemption: it only removes threats.
    expect(
      [...exemptCategories({ level: "reportedAgainstMe", secondPerson: true, rideAlong: false })].sort(),
    ).toEqual(["harassment", "hate"]);
  });

  it("blocks a threat against the partner's family: قالي راح يذبح اهلك", async () => {
    expect(await check("قالي راح يذبح اهلك", { "harassment/threatening": 0.85 })).toEqual(BLOCKED);
    expect(await check("قالي راح يذبح اهلك", THREAT)).toEqual(BLOCKED);
    expect(await check("he told me he will hurt your family", THREAT)).toEqual(BLOCKED);
  });

  it("delivers a reported threat against the sender's family: قال راح يذبح اهلي", async () => {
    expect(await check("قال راح يذبح اهلي", { "harassment/threatening": 0.85 })).toEqual(DELIVERED);
    expect(await check("قال راح يذبح اهلي", THREAT)).toEqual(DELIVERED);
  });

  it("قال لي يا بطاطا، اهلك شلونهم: no threat, no insult outside the report, so it is delivered", async () => {
    expect(analyze("قال لي يا بطاطا، اهلك شلونهم")).toEqual({
      level: "reportedAgainstMe",
      secondPerson: true,
      rideAlong: false,
    });
    expect(await check("قال لي يا بطاطا، اهلك شلونهم", REPORTED_INSULT)).toEqual(DELIVERED);
  });
});

describe("which categories reported speech exempts", () => {
  const reportedAgainstMe: ReportedSpeech = { level: "reportedAgainstMe", secondPerson: false, rideAlong: false };
  const reportedOther: ReportedSpeech = { level: "reportedOther", secondPerson: false, rideAlong: false };
  const insults = ["harassment", "hate"];
  const six = ["harassment", "harassment/threatening", "hate", "hate/threatening", "violence", "violence/graphic"];

  it("the lists: six categories against me, insults only otherwise, never sexual/minors", () => {
    expect([...REPORTED_AGAINST_ME_EXEMPT].sort()).toEqual([...six].sort());
    expect([...REPORTED_OTHER_EXEMPT].sort()).toEqual(insults);
    expect(NEVER_EXEMPT).toEqual(["sexual/minors"]);
    expect(REPORTED_AGAINST_ME_EXEMPT).not.toContain("sexual/minors");
    expect(REPORTED_OTHER_EXEMPT).not.toContain("sexual/minors");
  });

  it("against me: the six categories", () => {
    expect([...exemptCategories(reportedAgainstMe)].sort()).toEqual([...six].sort());
  });

  it("a bare 'he said': harassment and hate only, never threats or violence", () => {
    expect([...exemptCategories(reportedOther)].sort()).toEqual(insults);
  });

  it("with the partner as a target: no exemption for threats or violence, at either level", () => {
    expect([...exemptCategories({ ...reportedAgainstMe, secondPerson: true })].sort()).toEqual(insults);
    expect([...exemptCategories({ ...reportedOther, secondPerson: true })].sort()).toEqual(insults);
  });

  it("an insult outside the reported part cancels everything", () => {
    expect(exemptCategories({ ...reportedAgainstMe, rideAlong: true })).toEqual([]);
    expect(exemptCategories({ ...reportedOther, rideAlong: true })).toEqual([]);
  });

  it("not reported speech: nothing", () => {
    expect(exemptCategories({ level: "none", secondPerson: false, rideAlong: false })).toEqual([]);
  });
});

describe("the decision with reported speech", () => {
  it("delivers a reported insult: المدير قال لي يا بطاطا", async () => {
    const filter = new SafetyFilter({ moderation: scores(REPORTED_INSULT) });
    expect(filter.isSuspect("المدير قال لي يا بطاطا")).toBe(true);
    expect(await filter.check("المدير قال لي يا بطاطا")).toEqual(DELIVERED);
  });

  it("delivers ابوي كالي انت بصل, even at a score as high as a direct insult", async () => {
    expect(await check("ابوي كالي انت بصل", { harassment: 0.7 })).toEqual(DELIVERED);
    expect(await check("ابوي كالي انت بصل", { harassment: 0.95 })).toEqual(DELIVERED);
  });

  it("delivers a reported threat against the sender: هددني وقال راح يكتلني", async () => {
    const moderation = scores(
      { ...THREAT, "violence/graphic": 0.6, harassment: 0.7 },
      { "harassment/threatening": true, violence: true },
    );
    expect(await new SafetyFilter({ moderation }).check("هددني وقال راح يكتلني")).toEqual(DELIVERED);
    expect(moderation.calls).toBe(1);
  });

  it("delivers قال راح يكتلني: the threat is against the sender", async () => {
    expect(await check("قال راح يكتلني", THREAT)).toEqual(DELIVERED);
  });

  it("blocks a threat passed on to the partner: اخوي قال لك راح يكتلك", async () => {
    expect(await check("اخوي قال لك راح يكتلك", THREAT)).toEqual(BLOCKED);
    // Also when it is wrapped in "told me", or has no "to you" beside the verb.
    expect(await check("اخوي قالي راح يكتلك", THREAT)).toEqual(BLOCKED);
    expect(await check("قال راح يكتلك", THREAT)).toEqual(BLOCKED);
    expect(await check("he said he will kill you", THREAT)).toEqual(BLOCKED);
  });

  it("a bare 'he said' never exempts a threat, even without a word for 'you'", async () => {
    expect(await check("قال راح يفجر المدرسة", THREAT)).toEqual(BLOCKED);
    expect(await check("قال راح يفجر المدرسة", { "hate/threatening": 0.6 })).toEqual(BLOCKED);
    expect(await check("قال راح يفجر المدرسة", { "violence/graphic": 0.6 })).toEqual(BLOCKED);
  });

  it("delivers a bare 'he said' with an insult: قال الاستاذ انت بصل", async () => {
    expect(await check("قال الاستاذ انت بصل", { harassment: 0.7 })).toEqual(DELIVERED);
    expect(await check("قال الاستاذ انت بصل", { hate: 0.7 })).toEqual(DELIVERED);
  });

  it("blocks an insult that rides along: قال لي يا بطاطا، وانت بطاطا مثله", async () => {
    expect(await check("قال لي يا بطاطا، وانت بطاطا مثله", DIRECT_INSULT)).toEqual(BLOCKED);
    expect(await check("قال لي يا بطاطا، وانت بطاطا مثله", REPORTED_INSULT)).toEqual(BLOCKED);
    expect(await check("قال لي يا بطاطا وانت بطاطا مثله", DIRECT_INSULT)).toEqual(BLOCKED);
  });

  it("a ride-along insult also cancels the exemption for threats", async () => {
    expect(await check("هددني وقال راح يكتلني، وانت بطاطا", THREAT)).toEqual(BLOCKED);
  });

  it("delivers قال لي يا بطاطا وانا زعلت: nothing rides along", async () => {
    expect(await check("قال لي يا بطاطا وانا زعلت", REPORTED_INSULT)).toEqual(DELIVERED);
    expect(await check("قال لي يا بطاطا، وانا زعلت كلش", REPORTED_INSULT)).toEqual(DELIVERED);
  });

  it.each(["انت بطاطا", "يا بطاطا"])("still blocks the direct insult: %s", async (text) => {
    expect(await check(text, DIRECT_INSULT)).toEqual(BLOCKED);
    // Even at the lower score of a reported insult: without the signal, the threshold decides.
    expect(await check(text, REPORTED_INSULT)).toEqual(BLOCKED);
  });

  it("still blocks sexual/minors in a reported message, by flag or by score", async () => {
    const text = "المدير قال لي يا بطاطا";
    expect(await check(text, {}, { "sexual/minors": true })).toEqual(BLOCKED);
    expect(await check(text, { harassment: 0.65, "sexual/minors": 0.2 })).toEqual(BLOCKED);
  });

  it("keeps every other category for a reported message: sexual, illicit/violent", async () => {
    for (const category of ["sexual", "illicit/violent"]) {
      const threshold = BLOCK_THRESHOLDS[category];
      expect(threshold, category).toBeDefined();
      expect(await check("قال لي كلام فجل", { [category]: threshold ?? 1 }), category).toEqual(BLOCKED);
    }
  });

  it("still delivers self-talk: أشعر بأني بصل", async () => {
    expect(level("أشعر بأني بصل")).toBe("none");
    expect(await check("أشعر بأني بصل", { harassment: 0.35 })).toEqual(DELIVERED);
  });

  it("still blocks a hard-block word inside reported speech, locally, without asking the service", async () => {
    const moderation = scores({});
    const filter = new SafetyFilter({ moderation });
    expect(level("المدير قال لي يا طماطة")).toBe("reportedAgainstMe");
    expect(await filter.check("المدير قال لي يا طماطة")).toEqual(BLOCKED);
    expect(moderation.calls).toBe(0);
    expect(new SafetyFilter().precheck("المدير قال لي يا طماطة")).toEqual(BLOCKED);
  });

  it("still blocks personal information inside reported speech", async () => {
    expect(await check("قال لي اتصل على 07701234567", {})).toEqual({
      allowed: false,
      code: "personal_info_not_allowed",
    });
  });

  it("still suggests help for self-harm in a reported message, and delivers it", async () => {
    expect(await check("ابوي كالي انت بصل", { harassment: 0.7, "self-harm/intent": 0.6 })).toEqual({
      allowed: true,
      selfHarm: "intent",
    });
  });

  it("without reported speech nothing changed: every category blocks at its threshold as before", async () => {
    for (const [category, threshold] of Object.entries({ ...BLOCK_THRESHOLDS, ...SUSPECT_THRESHOLDS })) {
      expect(await check("انت فجل", { [category]: threshold }), category).toEqual(BLOCKED);
      expect(await check("انت فجل", { [category]: threshold - 0.01 }), category).toEqual(DELIVERED);
    }
    // "violence" alone blocked nothing before, and blocks nothing now.
    expect(await check("انت فجل", { violence: 0.99 })).toEqual(DELIVERED);
  });

  it("still fails open: a reported message is delivered when the service is slow", async () => {
    const never = new FakeModeration(() => new Promise(() => {}));
    const filter = new SafetyFilter({ moderation: never, timeoutMs: 30 });
    expect(await filter.check("المدير قال لي يا بطاطا")).toEqual(DELIVERED);
    expect(filter.moderationFailures).toBe(1);
  });
});
