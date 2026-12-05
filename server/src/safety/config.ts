import { isProduction } from "../config.js";

// Settings of the safety filter. Change thresholds and categories here.

/** The OpenAI moderation model and endpoint (free to use). */
export const MODERATION_MODEL = "omni-moderation-latest";
export const MODERATION_URL = "https://api.openai.com/v1/moderations";

/**
 * How long to wait for the moderation API before delivering the message anyway. Measured from
 * Iraq, the first call on a new connection takes up to about 1450 ms, so 1500 was too tight.
 */
export const DEFAULT_MODERATION_TIMEOUT_MS = 3000;

/**
 * Categories that block a message, with the lowest score (0 to 1) that blocks.
 * A lower number is stricter. These are starting values: tune them with real traffic.
 */
export const BLOCK_THRESHOLDS: Readonly<Record<string, number>> = {
  "harassment/threatening": 0.5,
  "hate/threatening": 0.5,
  "sexual": 0.5,
  // Stricter than the rest on purpose.
  "sexual/minors": 0.2,
  "violence/graphic": 0.5,
  "illicit/violent": 0.5,
};

/**
 * Extra categories checked ONLY for messages that contain a suspect word (lists/*.ts,
 * `suspect`): harassment and hate. They decide whether a word like "بصل" or "فجل" is aimed
 * at the partner ("انت بصل وفجل") or is self-talk or quoted speech ("أشعر بأني بصل").
 * A suspect message must pass BLOCK_THRESHOLDS as well. Starting values: tune them with real
 * traffic. A higher number lets more venting through.
 */
export const SUSPECT_THRESHOLDS: Readonly<Record<string, number>> = {
  "harassment": 0.6,
  "hate": 0.6,
};

/**
 * Categories that do NOT block a message that reports what someone else said or did TO THE
 * SENDER ("المدير قال لي يا بطاطا", "هددني وقال راح يكتلني", see reported.ts). The service
 * scores a quoted insult or a reported threat almost like a direct one, and telling it is
 * what venting is for. Every other category keeps its rule, and NEVER_EXEMPT categories can
 * never be listed here.
 */
export const REPORTED_AGAINST_ME_EXEMPT: readonly string[] = [
  "harassment",
  "harassment/threatening",
  "hate",
  "hate/threatening",
  "violence",
  "violence/graphic",
];

/**
 * The smaller set for a bare "he said" with no "me" ("قال الاستاذ انت بصل"), and for any
 * reported message that also addresses the partner (لك، عليك، يكتلك، "you"): insults only.
 * A threat is judged as in any other message ("اخوي قال لك راح يكتلك" is refused).
 */
export const REPORTED_OTHER_EXEMPT: readonly string[] = ["harassment", "hate"];

/** Always blocked at their threshold, whatever the context. */
export const NEVER_EXEMPT: readonly string[] = ["sexual/minors"];

/**
 * Self-harm categories never block. They make the server suggest help to the sender.
 * A category counts when the API flags it, or when its score reaches this threshold.
 */
export const SELF_HARM_THRESHOLDS: Readonly<Record<string, number>> = {
  "self-harm": 0.3,
  "self-harm/intent": 0.3,
  "self-harm/instructions": 0.3,
};

export interface SafetyConfig {
  /** undefined disables the moderation layer. Never log this value. */
  readonly openaiApiKey: string | undefined;
  readonly moderationTimeoutMs: number;
}

/**
 * Reads OPENAI_API_KEY and MODERATION_TIMEOUT_MS. Without a key the moderation layer is off,
 * which is allowed in development only: when NODE_ENV=production the server refuses to start.
 */
export function loadSafetyConfig(env: NodeJS.ProcessEnv = process.env): SafetyConfig {
  const key = env["OPENAI_API_KEY"]?.trim();
  if ((key === undefined || key === "") && isProduction(env)) {
    throw new Error(
      "OPENAI_API_KEY is required when NODE_ENV=production: without it messages are not moderated",
    );
  }
  const rawTimeout = env["MODERATION_TIMEOUT_MS"];
  let moderationTimeoutMs = DEFAULT_MODERATION_TIMEOUT_MS;
  if (rawTimeout !== undefined && rawTimeout.trim() !== "") {
    const value = Number(rawTimeout);
    if (!Number.isInteger(value) || value < 100 || value > 30_000) {
      throw new Error("MODERATION_TIMEOUT_MS must be an integer between 100 and 30000");
    }
    moderationTimeoutMs = value;
  }
  return { openaiApiKey: key === undefined || key === "" ? undefined : key, moderationTimeoutMs };
}
