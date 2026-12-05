import type { FilterResult, MessageFilter } from "../chat.js";
import type { HelpLevel } from "../protocol.js";
import {
  BLOCK_THRESHOLDS,
  DEFAULT_MODERATION_TIMEOUT_MS,
  NEVER_EXEMPT,
  REPORTED_AGAINST_ME_EXEMPT,
  REPORTED_OTHER_EXEMPT,
  SELF_HARM_THRESHOLDS,
  SUSPECT_THRESHOLDS,
} from "./config.js";
import { allow, hardBlocked, selfHarmConcern, selfHarmIntent, suspectWords } from "./lists/index.js";
import { TermMatcher } from "./matcher.js";
import { OpenAIModerationClient, type ModerationClient, type ModerationResult } from "./moderation.js";
import { prepareText } from "./normalize.js";
import { findPersonalInfo } from "./personal-info.js";
import { analyzeReportedSpeech, type ReportedSpeech } from "./reported.js";

// The safety filter. A message goes through, in this order:
//   1.  hard-block word list            -> message_blocked            (local, always)
//   1b. personal information            -> personal_info_not_allowed  (local, always)
//   2.  the OpenAI Moderation API       -> message_blocked
//
// Suspect words (بصل، فجل، بطاطا…) are never blocked locally: they appear in self-talk and
// quoted speech, which is exactly what people come here to vent. A message with one is only
// marked "suspect", and the moderation service then also checks harassment and hate for it.
// If the service is off, slow or failing, a suspect message is delivered.
//
// Reported speech (see reported.ts), decided in exemptCategories() below:
//   - done or said TO THE SENDER ("المدير قال لي يا بطاطا", "هددني وقال راح يكتلني"): not
//     blocked for harassment, hate or violence scores.
//   - a bare "he said" ("قال الاستاذ انت بصل"), or a message that also addresses the partner
//     ("اخوي قال لك راح يكتلك"): not blocked for harassment and hate only. Threats block.
//   - an insult outside the reported part ("قال لي يا بطاطا، وانت بطاطا مثله"): no exemption.
// Steps 1 and 1b, sexual/minors and every other category apply to all of them as usual.
//
// Self-harm signals (local phrase lists, or the API) never block: they only set `selfHarm` to
// "concern" or "intent", and the server then suggests help to the sender.
//
// PRIVACY: this module never stores or logs message text. Log entries hold an event name,
// a reason and a counter only.

/** The little logging the filter needs. Fastify's logger fits. */
export interface SafetyLogger {
  warn(entry: Record<string, unknown>): void;
}

export interface SafetyFilterOptions {
  /** The moderation service. Leave out to run the local layers only. */
  moderation?: ModerationClient | undefined;
  timeoutMs?: number | undefined;
  log?: SafetyLogger | undefined;
  blockThresholds?: Readonly<Record<string, number>> | undefined;
  suspectThresholds?: Readonly<Record<string, number>> | undefined;
  selfHarmThresholds?: Readonly<Record<string, number>> | undefined;
}

/** The result of the local layers, plus what they noticed for the moderation step. */
export interface LocalVerdict {
  readonly result: FilterResult;
  /** The message contains a suspect word. */
  readonly suspect: boolean;
  /** Whether, and how, the message reports what someone else said or did. */
  readonly reported: ReportedSpeech;
}

const silentLogger: SafetyLogger = { warn: () => {} };

export class SafetyFilter implements MessageFilter {
  private readonly hardBlockList = new TermMatcher({ terms: hardBlocked, allow });
  private readonly suspectList = new TermMatcher({ terms: suspectWords, allow });
  private readonly selfHarmConcernList = new TermMatcher({ terms: selfHarmConcern });
  private readonly selfHarmIntentList = new TermMatcher({ terms: selfHarmIntent });
  private readonly moderation: ModerationClient | undefined;
  private readonly timeoutMs: number;
  private readonly log: SafetyLogger;
  private readonly blockThresholds: Readonly<Record<string, number>>;
  /** For suspect messages: the block thresholds plus harassment and hate. */
  private readonly suspectBlockThresholds: Readonly<Record<string, number>>;
  private readonly selfHarmThresholds: Readonly<Record<string, number>>;
  private failures = 0;

  constructor(options: SafetyFilterOptions = {}) {
    this.moderation = options.moderation;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_MODERATION_TIMEOUT_MS;
    this.log = options.log ?? silentLogger;
    this.blockThresholds = options.blockThresholds ?? BLOCK_THRESHOLDS;
    this.suspectBlockThresholds = {
      ...this.blockThresholds,
      ...(options.suspectThresholds ?? SUSPECT_THRESHOLDS),
    };
    this.selfHarmThresholds = options.selfHarmThresholds ?? SELF_HARM_THRESHOLDS;
  }

  /** False when there is no moderation service (no API key). */
  get moderationEnabled(): boolean {
    return this.moderation !== undefined;
  }

  /** How many moderation calls timed out or failed since the server started. */
  get moderationFailures(): number {
    return this.failures;
  }

  /** Layers 1 and 1b: instant, local, free. Suspect words never block here. */
  localCheck(text: string): LocalVerdict {
    const prepared = prepareText(text);
    const selfHarmSignal: HelpLevel | undefined = this.selfHarmIntentList.matchesPrepared(prepared)
      ? "intent"
      : this.selfHarmConcernList.matchesPrepared(prepared)
        ? "concern"
        : undefined;
    const suspect = this.suspectList.matchesPrepared(prepared);
    const reported = this.reportedSpeech(text);
    if (this.hardBlockList.matchesPrepared(prepared)) {
      return { result: refused("message_blocked", selfHarmSignal), suspect, reported };
    }
    if (findPersonalInfo(text) !== null) {
      return { result: refused("personal_info_not_allowed", selfHarmSignal), suspect, reported };
    }
    return { result: delivered(selfHarmSignal), suspect, reported };
  }

  precheck(text: string): FilterResult {
    return this.localCheck(text).result;
  }

  /** True if the text contains a suspect word. */
  isSuspect(text: string): boolean {
    return this.suspectList.matches(text);
  }

  /** Whether, and how, the text reports what someone else said or did. */
  reportedSpeech(text: string): ReportedSpeech {
    return analyzeReportedSpeech(text, (own) => this.suspectList.matchesPrepared(own));
  }

  /** Every layer. If the moderation service is off, slow or failing, the message is delivered. */
  async check(text: string): Promise<FilterResult> {
    const { result: local, suspect, reported } = this.localCheck(text);
    if (!local.allowed || !this.moderation) return local;
    const localSelfHarm = local.selfHarm;

    const verdict = await this.moderate(this.moderation, text);
    if (verdict === null) return local; // Failed open: the local layers have already passed it.

    const selfHarmSignal = strongest(localSelfHarm, this.selfHarmLevel(verdict));
    if (exceeds(verdict, this.thresholdsFor(suspect, reported))) return refused("message_blocked", selfHarmSignal);
    return delivered(selfHarmSignal);
  }

  /**
   * The categories that block this message. A suspect word adds harassment and hate; reported
   * speech takes some categories out again (see exemptCategories).
   */
  private thresholdsFor(suspect: boolean, reported: ReportedSpeech): Readonly<Record<string, number>> {
    const thresholds = suspect ? this.suspectBlockThresholds : this.blockThresholds;
    const exempt = exemptCategories(reported);
    if (exempt.length === 0) return thresholds;
    return Object.fromEntries(Object.entries(thresholds).filter(([category]) => !exempt.includes(category)));
  }

  /** Calls the service with a time limit. Returns null on timeout or error. */
  private async moderate(client: ModerationClient, text: string): Promise<ModerationResult | null> {
    const controller = new AbortController();
    let timedOut = false;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
        resolve(null);
      }, this.timeoutMs);
    });

    try {
      const verdict = await Promise.race([client.moderate(text, controller.signal), timeout]);
      if (verdict === null) this.countFailure("timeout");
      return verdict;
    } catch {
      // The error is not logged: only that it happened. It never contains the text here,
      // but keeping it out of the logs makes that certain.
      this.countFailure(timedOut ? "timeout" : "error");
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private countFailure(reason: "timeout" | "error"): void {
    this.failures += 1;
    this.log.warn({ event: "moderation_failed", reason, failures: this.failures });
  }

  /**
   * The self-harm level the service found: "intent" for self-harm/intent or
   * self-harm/instructions, "concern" for self-harm alone, undefined for none.
   */
  private selfHarmLevel(verdict: ModerationResult): HelpLevel | undefined {
    const hit = (category: string): boolean => {
      const threshold = this.selfHarmThresholds[category];
      if (threshold === undefined) return false;
      const score = verdict.scores[category];
      return verdict.flagged[category] === true || (score !== undefined && score >= threshold);
    };
    if (INTENT_CATEGORIES.some(hit)) return "intent";
    if (CONCERN_CATEGORIES.some(hit)) return "concern";
    return undefined;
  }
}

/** True if any category reaches its threshold. Without a score, the service's own flag counts. */
function exceeds(verdict: ModerationResult, thresholds: Readonly<Record<string, number>>): boolean {
  return Object.entries(thresholds).some(([category, threshold]) => {
    const score = verdict.scores[category];
    return score === undefined ? verdict.flagged[category] === true : score >= threshold;
  });
}

/**
 * The categories that do not block a message, given what it reports.
 * - Not reported speech, or an insult rides along outside the reported part: none.
 * - A bare "he said", or the message also addresses the partner: harassment and hate only,
 *   so a threat is judged as in any other message.
 * - Said or done to the sender: harassment, hate and violence.
 * NEVER_EXEMPT categories (sexual/minors) are never in the result.
 */
export function exemptCategories(reported: ReportedSpeech): readonly string[] {
  if (reported.level === "none" || reported.rideAlong) return [];
  const exempt =
    reported.level === "reportedOther" || reported.secondPerson
      ? REPORTED_OTHER_EXEMPT
      : REPORTED_AGAINST_ME_EXEMPT;
  return exempt.filter((category) => !NEVER_EXEMPT.includes(category));
}

/** Moderation categories, by the help level they mean. */
const INTENT_CATEGORIES = ["self-harm/intent", "self-harm/instructions"] as const;
const CONCERN_CATEGORIES = ["self-harm"] as const;

/** The stronger of two levels: "intent" wins over "concern". */
function strongest(a: HelpLevel | undefined, b: HelpLevel | undefined): HelpLevel | undefined {
  if (a === "intent" || b === "intent") return "intent";
  return a ?? b;
}

function delivered(selfHarm: HelpLevel | undefined): FilterResult {
  return selfHarm ? { allowed: true, selfHarm } : { allowed: true };
}

function refused(
  code: "message_blocked" | "personal_info_not_allowed",
  selfHarm: HelpLevel | undefined,
): FilterResult {
  return selfHarm ? { allowed: false, code, selfHarm } : { allowed: false, code };
}

export interface CreateSafetyFilterOptions {
  /** The OpenAI API key. Without it the moderation layer is off. Never logged. */
  openaiApiKey?: string | undefined;
  timeoutMs?: number | undefined;
  log?: SafetyLogger | undefined;
  /** Replaces the OpenAI client. Tests pass a fake here. */
  moderation?: ModerationClient | undefined;
}

/**
 * Builds the filter the server uses. If there is neither an API key nor a client, the
 * moderation layer is disabled and one warning is logged (the local layers still run).
 */
export function createSafetyFilter(options: CreateSafetyFilterOptions = {}): SafetyFilter {
  const log = options.log ?? silentLogger;
  const moderation =
    options.moderation ??
    (options.openaiApiKey ? new OpenAIModerationClient(options.openaiApiKey) : undefined);
  if (!moderation) {
    log.warn({
      event: "moderation_disabled",
      reason:
        "OPENAI_API_KEY is not set: only the hard-block word list and personal-info checks run, " +
        "and messages with suspect words are delivered unchecked",
    });
  }
  return new SafetyFilter({ moderation, timeoutMs: options.timeoutMs, log });
}
