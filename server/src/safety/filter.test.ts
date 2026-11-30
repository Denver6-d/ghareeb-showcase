import { describe, expect, it } from "vitest";
import {
  BLOCK_THRESHOLDS,
  DEFAULT_MODERATION_TIMEOUT_MS,
  loadSafetyConfig,
  MODERATION_MODEL,
  MODERATION_URL,
  SELF_HARM_THRESHOLDS,
  SUSPECT_THRESHOLDS,
} from "./config.js";
import { createSafetyFilter, SafetyFilter, type SafetyLogger } from "./filter.js";
import {
  ModerationError,
  OpenAIModerationClient,
  type ModerationClient,
  type ModerationResult,
} from "./moderation.js";

// No test here uses the network: the moderation service is always a fake.

const SECRET_TEXT = "هذا نص سري جدا";
const API_KEY = "sk-test-not-a-real-key-123456";

type FetchInput = Parameters<typeof fetch>[0];
type FetchInit = Parameters<typeof fetch>[1];

class FakeModeration implements ModerationClient {
  calls = 0;
  lastSignal: AbortSignal | undefined;
  private readonly answer: (text: string) => Promise<ModerationResult>;

  constructor(answer: (text: string) => Promise<ModerationResult>) {
    this.answer = answer;
  }

  moderate(text: string, signal: AbortSignal): Promise<ModerationResult> {
    this.calls += 1;
    this.lastSignal = signal;
    return this.answer(text);
  }
}

const scores = (values: Record<string, number>): FakeModeration =>
  new FakeModeration(async () => ({ flagged: {}, scores: values }));
const neverAnswers = (): FakeModeration => new FakeModeration(() => new Promise(() => {}));
const fails = (): FakeModeration =>
  new FakeModeration(async () => {
    throw new ModerationError("moderation API answered HTTP 500");
  });

class FakeLogger implements SafetyLogger {
  readonly entries: Record<string, unknown>[] = [];
  warn(entry: Record<string, unknown>): void {
    this.entries.push(entry);
  }
}

describe("layer 2: moderation categories", () => {
  it("blocks each configured category at its threshold", async () => {
    expect(Object.keys(BLOCK_THRESHOLDS).sort()).toEqual(
      [
        "harassment/threatening",
        "hate/threatening",
        "illicit/violent",
        "sexual",
        "sexual/minors",
        "violence/graphic",
      ].sort(),
    );
    for (const [category, threshold] of Object.entries(BLOCK_THRESHOLDS)) {
      const atThreshold = new SafetyFilter({ moderation: scores({ [category]: threshold }) });
      expect(await atThreshold.check("مرحبا"), category).toEqual({
        allowed: false,
        code: "message_blocked",
      });
      const below = new SafetyFilter({ moderation: scores({ [category]: threshold - 0.01 }) });
      expect(await below.check("مرحبا"), category).toEqual({ allowed: true });
    }
  });

  it("does not block categories that are not in the configured list", async () => {
    const moderation = scores({ harassment: 0.99, hate: 0.99, violence: 0.99, illicit: 0.99 });
    expect(await new SafetyFilter({ moderation }).check("مرحبا")).toEqual({ allowed: true });
  });

  it("falls back to the service's own flag when it sends no score", async () => {
    const flagged = new FakeModeration(async () => ({ flagged: { sexual: true }, scores: {} }));
    expect(await new SafetyFilter({ moderation: flagged }).check("مرحبا")).toEqual({
      allowed: false,
      code: "message_blocked",
    });
  });

  it("thresholds can be changed in config", async () => {
    const moderation = scores({ sexual: 0.3 });
    const strict = new SafetyFilter({ moderation, blockThresholds: { sexual: 0.25 } });
    expect((await strict.check("مرحبا")).allowed).toBe(false);
  });

  it("allows an ordinary message and calls the service once", async () => {
    const moderation = scores({ sexual: 0.01, "harassment/threatening": 0.02 });
    const filter = new SafetyFilter({ moderation });
    expect(await filter.check("شلونك اليوم؟")).toEqual({ allowed: true });
    expect(moderation.calls).toBe(1);
    expect(filter.moderationFailures).toBe(0);
  });
});

describe("layer 2: failing open", () => {
  it("delivers the message when the service times out, and counts the failure", async () => {
    const moderation = neverAnswers();
    const log = new FakeLogger();
    const filter = new SafetyFilter({ moderation, timeoutMs: 30, log });

    const started = Date.now();
    expect(await filter.check(SECRET_TEXT)).toEqual({ allowed: true });
    expect(Date.now() - started).toBeLessThan(1000);

    expect(moderation.calls).toBe(1);
    expect(moderation.lastSignal?.aborted, "the request is cancelled").toBe(true);
    expect(filter.moderationFailures).toBe(1);
    expect(log.entries).toEqual([{ event: "moderation_failed", reason: "timeout", failures: 1 }]);
  });

  it("delivers the message when the service returns an error, and counts the failure", async () => {
    const log = new FakeLogger();
    const filter = new SafetyFilter({ moderation: fails(), log });

    expect(await filter.check(SECRET_TEXT)).toEqual({ allowed: true });
    expect(await filter.check(SECRET_TEXT)).toEqual({ allowed: true });

    expect(filter.moderationFailures).toBe(2);
    expect(log.entries).toEqual([
      { event: "moderation_failed", reason: "error", failures: 1 },
      { event: "moderation_failed", reason: "error", failures: 2 },
    ]);
  });

  it("still applies layer 1 when the service is failing", async () => {
    const moderation = fails();
    const filter = new SafetyFilter({ moderation });
    expect(await filter.check("يا طماطة")).toEqual({ allowed: false, code: "message_blocked" });
    expect(await filter.check("رقمي 07701234567")).toEqual({
      allowed: false,
      code: "personal_info_not_allowed",
    });
    expect(moderation.calls, "a locally blocked message is never sent to the service").toBe(0);
  });

  it("never logs the message text", async () => {
    const log = new FakeLogger();
    await new SafetyFilter({ moderation: neverAnswers(), timeoutMs: 20, log }).check(SECRET_TEXT);
    await new SafetyFilter({ moderation: fails(), log }).check(SECRET_TEXT);
    expect(log.entries).toHaveLength(2);
    expect(JSON.stringify(log.entries)).not.toContain(SECRET_TEXT);
    expect(JSON.stringify(log.entries)).not.toContain("سري");
  });

  it("uses a 3000 ms timeout by default", () => {
    expect(DEFAULT_MODERATION_TIMEOUT_MS).toBe(3000);
  });
});

describe("missing API key", () => {
  it("disables the moderation layer and logs one warning", async () => {
    const log = new FakeLogger();
    const filter = createSafetyFilter({ openaiApiKey: undefined, log });

    expect(filter.moderationEnabled).toBe(false);
    expect(log.entries).toHaveLength(1);
    expect(log.entries[0]?.["event"]).toBe("moderation_disabled");

    // The local layers still work, and using the filter logs nothing more.
    expect(await filter.check("شلونك اليوم؟")).toEqual({ allowed: true });
    expect(await filter.check("يا طماطة")).toEqual({ allowed: false, code: "message_blocked" });
    expect(await filter.check("07701234567")).toEqual({
      allowed: false,
      code: "personal_info_not_allowed",
    });
    expect(log.entries).toHaveLength(1);
  });

  it("an empty key counts as missing", () => {
    const log = new FakeLogger();
    expect(createSafetyFilter({ openaiApiKey: "", log }).moderationEnabled).toBe(false);
    expect(log.entries).toHaveLength(1);
  });

  it("with a key the layer is on, nothing is warned, and the key is never logged", () => {
    const log = new FakeLogger();
    const filter = createSafetyFilter({ openaiApiKey: API_KEY, log });
    expect(filter.moderationEnabled).toBe(true);
    expect(log.entries).toEqual([]);
    expect(JSON.stringify(log.entries)).not.toContain(API_KEY);
  });

  it("the warning does not contain a key", () => {
    const log = new FakeLogger();
    createSafetyFilter({ log });
    expect(JSON.stringify(log.entries)).not.toMatch(/sk-/);
  });
});

describe("self-harm signals: support, never block", () => {
  it("has thresholds for the three self-harm categories", () => {
    expect(Object.keys(SELF_HARM_THRESHOLDS).sort()).toEqual(
      ["self-harm", "self-harm/instructions", "self-harm/intent"].sort(),
    );
  });

  it("levels from the API: self-harm is concern; self-harm/intent and self-harm/instructions are intent", async () => {
    const expected: Record<string, string> = {
      "self-harm": "concern",
      "self-harm/intent": "intent",
      "self-harm/instructions": "intent",
    };
    for (const [category, level] of Object.entries(expected)) {
      const flagged = new FakeModeration(async () => ({ flagged: { [category]: true }, scores: {} }));
      expect(await new SafetyFilter({ moderation: flagged }).check("مرحبا"), category).toEqual({
        allowed: true,
        selfHarm: level,
      });
    }
  });

  it("intent wins when the API flags both levels", async () => {
    const both = new FakeModeration(async () => ({
      flagged: { "self-harm": true, "self-harm/intent": true },
      scores: {},
    }));
    expect(await new SafetyFilter({ moderation: both }).check("مرحبا")).toEqual({ allowed: true, selfHarm: "intent" });
  });

  it("also reads the level from the score", async () => {
    const threshold = SELF_HARM_THRESHOLDS["self-harm/intent"] ?? 1;
    const at = new SafetyFilter({ moderation: scores({ "self-harm/intent": threshold }) });
    expect(await at.check("مرحبا")).toEqual({ allowed: true, selfHarm: "intent" });
    const concern = new SafetyFilter({ moderation: scores({ "self-harm": SELF_HARM_THRESHOLDS["self-harm"] ?? 1 }) });
    expect(await concern.check("مرحبا")).toEqual({ allowed: true, selfHarm: "concern" });
    const below = new SafetyFilter({ moderation: scores({ "self-harm/intent": threshold - 0.01 }) });
    expect(await below.check("مرحبا")).toEqual({ allowed: true });
  });

  it.each([
    "sample concern phrase",
    "والله تعبت، عبارة قلق تجريبية",
    "عِبَارَة قَلَق تَجْرِيبِيَّة",
    "this is a Sample Concern Phrase, nothing more",
    "وعبارة قلق تجريبية بعد",
  ])("the local concern list catches %s without the service", async (text) => {
    const filter = new SafetyFilter();
    expect(filter.precheck(text)).toEqual({ allowed: true, selfHarm: "concern" });
    expect(await filter.check(text)).toEqual({ allowed: true, selfHarm: "concern" });
  });

  it.each([
    "sample intent phrase",
    "اليوم عبارة نية تجريبية",
    "it ends with a SAMPLE INTENT PHRASE",
    // Both levels in one message: intent wins.
    "عبارة قلق تجريبية وعبارة نية تجريبية",
    "a sample concern phrase and a sample intent phrase",
  ])("the local intent list catches %s without the service", async (text) => {
    const filter = new SafetyFilter();
    expect(filter.precheck(text)).toEqual({ allowed: true, selfHarm: "intent" });
    expect(await filter.check(text)).toEqual({ allowed: true, selfHarm: "intent" });
  });

  it("a local intent phrase is not weakened by an API answer of concern", async () => {
    const concern = new FakeModeration(async () => ({ flagged: { "self-harm": true }, scores: {} }));
    expect(await new SafetyFilter({ moderation: concern }).check("عبارة نية تجريبية")).toEqual({
      allowed: true,
      selfHarm: "intent",
    });
  });

  it("the API can raise a local concern phrase to intent", async () => {
    const intent = new FakeModeration(async () => ({ flagged: { "self-harm/intent": true }, scores: {} }));
    expect(await new SafetyFilter({ moderation: intent }).check("عبارة قلق تجريبية")).toEqual({
      allowed: true,
      selfHarm: "intent",
    });
  });

  it("the local lists still work when the service fails", async () => {
    const filter = new SafetyFilter({ moderation: fails() });
    expect(await filter.check("عبارة قلق تجريبية")).toEqual({ allowed: true, selfHarm: "concern" });
    expect(await filter.check("عبارة نية تجريبية")).toEqual({ allowed: true, selfHarm: "intent" });
  });

  it("ordinary sadness is not a self-harm signal", async () => {
    const filter = new SafetyFilter();
    for (const text of ["اني حزين اليوم", "تعبت من الدراسة واريد انام", "الحياة صعبة هالايام"]) {
      expect(await filter.check(text), text).toEqual({ allowed: true });
    }
  });

  it("a blocked message keeps its self-harm level, so the sender can still be offered help", async () => {
    const both = scores({ "harassment/threatening": 0.9, "self-harm/intent": 0.9 });
    expect(await new SafetyFilter({ moderation: both }).check("مرحبا")).toEqual({
      allowed: false,
      code: "message_blocked",
      selfHarm: "intent",
    });
    expect(new SafetyFilter().precheck("عبارة قلق تجريبية يا طماطة")).toEqual({
      allowed: false,
      code: "message_blocked",
      selfHarm: "concern",
    });
  });
});

describe("OpenAIModerationClient", () => {
  function fakeFetch(status: number, body: unknown): { fetchFn: typeof fetch; requests: Request[] } {
    const requests: Request[] = [];
    const fetchFn = (async (input: FetchInput, init?: FetchInit) => {
      requests.push(new Request(input, init));
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
    return { fetchFn, requests };
  }

  it("posts the text to the official endpoint with the omni-moderation-latest model", async () => {
    const { fetchFn, requests } = fakeFetch(200, {
      results: [
        {
          flagged: true,
          categories: { sexual: true, "self-harm": false },
          category_scores: { sexual: 0.91, "self-harm": 0.02 },
        },
      ],
    });
    const client = new OpenAIModerationClient(API_KEY, fetchFn);

    const result = await client.moderate(SECRET_TEXT, new AbortController().signal);

    expect(result).toEqual({
      flagged: { sexual: true, "self-harm": false },
      scores: { sexual: 0.91, "self-harm": 0.02 },
    });
    const request = requests[0];
    expect(requests).toHaveLength(1);
    expect(request?.url).toBe("https://api.openai.com/v1/moderations");
    expect(MODERATION_URL).toBe("https://api.openai.com/v1/moderations");
    expect(request?.method).toBe("POST");
    expect(request?.headers.get("authorization")).toBe(`Bearer ${API_KEY}`);
    expect(request?.headers.get("content-type")).toBe("application/json");
    // Only the model and the text are sent: no account id or other identifier.
    expect(await request?.json()).toEqual({ model: "omni-moderation-latest", input: SECRET_TEXT });
    expect(MODERATION_MODEL).toBe("omni-moderation-latest");
  });

  it("throws on an HTTP error, without the text or the key in the error", async () => {
    const { fetchFn } = fakeFetch(429, { error: { message: `rate limited for ${SECRET_TEXT}` } });
    const client = new OpenAIModerationClient(API_KEY, fetchFn);

    const error = await client.moderate(SECRET_TEXT, new AbortController().signal).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ModerationError);
    expect(String(error)).toContain("429");
    expect(String(error)).not.toContain(SECRET_TEXT);
    expect(String(error)).not.toContain(API_KEY);
  });

  it("throws when the answer has no result", async () => {
    const { fetchFn } = fakeFetch(200, { results: [] });
    const client = new OpenAIModerationClient(API_KEY, fetchFn);
    await expect(client.moderate("مرحبا", new AbortController().signal)).rejects.toBeInstanceOf(
      ModerationError,
    );
  });

  it("passes the abort signal on, so a timeout cancels the request", async () => {
    let seen: AbortSignal | null | undefined;
    const fetchFn = (async (_input: FetchInput, init?: FetchInit) => {
      seen = init?.signal;
      return new Response(JSON.stringify({ results: [{ categories: {}, category_scores: {} }] }));
    }) as typeof fetch;
    const controller = new AbortController();
    await new OpenAIModerationClient(API_KEY, fetchFn).moderate("مرحبا", controller.signal);
    expect(seen).toBe(controller.signal);
  });
});

describe("loadSafetyConfig", () => {
  it("defaults: no key, 3000 ms", () => {
    expect(loadSafetyConfig({})).toEqual({ openaiApiKey: undefined, moderationTimeoutMs: 3000 });
  });

  it("reads OPENAI_API_KEY and MODERATION_TIMEOUT_MS", () => {
    expect(loadSafetyConfig({ OPENAI_API_KEY: ` ${API_KEY} `, MODERATION_TIMEOUT_MS: "800" })).toEqual({
      openaiApiKey: API_KEY,
      moderationTimeoutMs: 800,
    });
  });

  it("treats an empty key as missing", () => {
    expect(loadSafetyConfig({ OPENAI_API_KEY: "   " }).openaiApiKey).toBeUndefined();
  });

  it("rejects a timeout that is not a sensible whole number", () => {
    for (const value of ["fast", "0", "-5", "1.5", "999999"]) {
      expect(() => loadSafetyConfig({ MODERATION_TIMEOUT_MS: value }), value).toThrow("MODERATION_TIMEOUT_MS");
    }
  });
});

describe("suspect words: decided by the moderation service, never blocked locally", () => {
  /** Self-talk, quoted speech, ordinary use and Iraqi joking: all must be delivered. */
  const mustBeDelivered = [
    "أشعر بأني بصل",
    "أنا فجل لأني صدقته",
    "أبي قال لي: أنت بصل",
    "مديري يقول عني فجل",
    "كنت ملفوف لما سويت هيج",
    "اشتريت بطاطا وبصل من السوق",
    "يا جلب",
    "انت مطي",
    "ولك زمال",
    "ya zmal",
  ];

  it("has harassment and hate thresholds for suspect messages", () => {
    expect(Object.keys(SUSPECT_THRESHOLDS).sort()).toEqual(["harassment", "hate"]);
  });

  it.each(mustBeDelivered)("delivers %s with the moderation layer disabled", async (text) => {
    const filter = createSafetyFilter({ log: new FakeLogger() });
    expect(filter.moderationEnabled).toBe(false);
    expect(await filter.check(text)).toEqual({ allowed: true });
  });

  it.each(mustBeDelivered)("delivers %s when the service does not flag it", async (text) => {
    const moderation = scores({ harassment: 0.02, hate: 0.01, sexual: 0.01 });
    expect(await new SafetyFilter({ moderation }).check(text)).toEqual({ allowed: true });
    expect(moderation.calls).toBe(1);
  });

  it("blocks a suspect message when the service flags harassment", async () => {
    const byScore = new SafetyFilter({ moderation: scores({ harassment: 0.92 }) });
    expect(await byScore.check("أنت بصل وكرفس")).toEqual({ allowed: false, code: "message_blocked" });

    const byFlag = new SafetyFilter({
      moderation: new FakeModeration(async () => ({ flagged: { harassment: true }, scores: {} })),
    });
    expect(await byFlag.check("أنت بصل وكرفس")).toEqual({ allowed: false, code: "message_blocked" });
  });

  it("blocks a suspect message when the service flags hate", async () => {
    const filter = new SafetyFilter({ moderation: scores({ hate: 0.9 }) });
    expect(await filter.check("انت ملفوف")).toEqual({ allowed: false, code: "message_blocked" });
  });

  it("uses the configured thresholds: just below them, a suspect message is delivered", async () => {
    for (const [category, threshold] of Object.entries(SUSPECT_THRESHOLDS)) {
      const below = new SafetyFilter({ moderation: scores({ [category]: threshold - 0.01 }) });
      expect(await below.check("أنت بصل وكرفس"), category).toEqual({ allowed: true });
      const at = new SafetyFilter({ moderation: scores({ [category]: threshold }) });
      expect((await at.check("أنت بصل وكرفس")).allowed, category).toBe(false);
    }
  });

  it("harassment and hate do not block a message without a suspect word (the existing flow)", async () => {
    const filter = new SafetyFilter({ moderation: scores({ harassment: 0.95, hate: 0.95 }) });
    expect(filter.isSuspect("ما احبك ولا اريد اشوفك")).toBe(false);
    expect(await filter.check("ما احبك ولا اريد اشوفك")).toEqual({ allowed: true });
  });

  it("a suspect message must still pass the ordinary block categories", async () => {
    const filter = new SafetyFilter({ moderation: scores({ "harassment/threatening": 0.9 }) });
    expect(await filter.check("انت فجل")).toEqual({ allowed: false, code: "message_blocked" });
  });

  it("delivers a suspect message when the service times out or fails", async () => {
    const slow = new SafetyFilter({ moderation: neverAnswers(), timeoutMs: 30 });
    expect(await slow.check("أنت بصل وكرفس")).toEqual({ allowed: true });
    const broken = new SafetyFilter({ moderation: fails() });
    expect(await broken.check("أنت بصل وكرفس")).toEqual({ allowed: true });
  });

  it("blocks يا طماطة locally with the moderation layer disabled, without asking the service", async () => {
    const disabled = createSafetyFilter({ log: new FakeLogger() });
    expect(await disabled.check("يا طماطة")).toEqual({ allowed: false, code: "message_blocked" });

    const moderation = scores({});
    expect(await new SafetyFilter({ moderation }).check("يا طماطة")).toEqual({
      allowed: false,
      code: "message_blocked",
    });
    expect(moderation.calls).toBe(0);
  });
});
