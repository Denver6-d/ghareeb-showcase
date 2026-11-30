import { z } from "zod";
import { REPORT_REASONS } from "./reports.js";

// Human-readable description of this protocol: docs/protocol.md (keep both in sync).

export const KINDS = ["venting", "opinion", "boredom", "advice"] as const;
export const ROLES = ["listener", "venter", "giver", "seeker"] as const;
export const GENDERS = ["male", "female", "unspecified"] as const;

export type Kind = (typeof KINDS)[number];
export type Role = (typeof ROLES)[number];
export type Gender = (typeof GENDERS)[number];

// ---------- client -> server ----------

const id = z.string().min(1).max(64);

const authSchema = z.object({
  type: z.literal("auth"),
  token: z.string().min(1).max(200),
});

const joinQueueSchema = z.object({
  type: z.literal("join_queue"),
  kind: z.enum(KINDS),
  /** Omitted or null for boredom. */
  role: z.enum(ROLES).nullable().optional(),
  gender: z.enum(GENDERS),
  sameGenderOnly: z.boolean(),
});

const leaveQueueSchema = z.object({
  type: z.literal("leave_queue"),
});

const sendMessageSchema = z.object({
  type: z.literal("send_message"),
  chatId: id,
  clientMessageId: id,
  text: z.string(),
});

/** "I am typing". Carries no text: unknown fields are stripped by the schema. */
const typingSchema = z.object({
  type: z.literal("typing"),
  chatId: id,
});

const thankPartnerSchema = z.object({
  type: z.literal("thank_partner"),
  chatId: id,
});

const endChatSchema = z.object({
  type: z.literal("end_chat"),
  chatId: id,
});

/** The most messages one report can carry, and the longest each may be (characters). */
export const MAX_REPORT_MESSAGES = 50;
export const MAX_REPORT_TEXT_LENGTH = 1000;

/** A reported message, copied from the reporter's phone. The server verifies it against its seal. */
const reportedMessageSchema = z.object({
  messageId: id,
  // Counted in characters (code points), like chat messages. The byte cap stops huge inputs early.
  text: z
    .string()
    .max(MAX_REPORT_TEXT_LENGTH * 2)
    .refine((text) => [...text].length <= MAX_REPORT_TEXT_LENGTH),
});

const reportSchema = z.object({
  type: z.literal("report"),
  chatId: id,
  reason: z.enum(REPORT_REASONS),
  messages: z.array(reportedMessageSchema).max(MAX_REPORT_MESSAGES),
});

const blockPartnerSchema = z.object({
  type: z.literal("block_partner"),
  chatId: id,
});

/**
 * Deletes the account of this connection, for good. It carries nothing else: the connection is
 * already authenticated, and only the phone that holds the token can open one.
 */
const deleteAccountSchema = z.object({
  type: z.literal("delete_account"),
});

export const clientMessageSchema = z.discriminatedUnion("type", [
  authSchema,
  joinQueueSchema,
  leaveQueueSchema,
  sendMessageSchema,
  typingSchema,
  thankPartnerSchema,
  endChatSchema,
  reportSchema,
  blockPartnerSchema,
  deleteAccountSchema,
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type JoinQueueMessage = z.infer<typeof joinQueueSchema>;
export type SendMessageMessage = z.infer<typeof sendMessageSchema>;
export type TypingMessage = z.infer<typeof typingSchema>;
export type ThankPartnerMessage = z.infer<typeof thankPartnerSchema>;
export type EndChatMessage = z.infer<typeof endChatSchema>;
export type ReportMessage = z.infer<typeof reportSchema>;
export type BlockPartnerMessage = z.infer<typeof blockPartnerSchema>;

// ---------- server -> client ----------

export type ErrorCode =
  | "invalid_json"
  | "invalid_message"
  | "not_authenticated"
  | "auth_failed"
  | "auth_timeout"
  | "already_authenticated"
  | "replaced"
  | "invalid_role"
  | "gender_required"
  | "already_in_queue"
  | "already_in_chat"
  | "not_in_chat"
  | "partner_away"
  | "text_empty"
  | "text_too_long"
  | "links_not_allowed"
  | "rate_limited"
  | "message_blocked"
  | "personal_info_not_allowed"
  | "thanks_not_allowed"
  | "already_thanked"
  | "thanks_expired"
  | "already_reported"
  | "report_expired"
  | "block_expired"
  | "account_suspended";

/**
 * How strong a self-harm signal is: "concern" (wishing to die, not wanting to live) or
 * "intent" (an explicit intention or plan to kill or hurt oneself).
 */
export type HelpLevel = "concern" | "intent";

export type ChatEndReason =
  | "you_ended"
  | "partner_ended"
  | "partner_disconnected"
  /** Sent after a late reconnect: you were away longer than the grace period. */
  | "reconnect_timeout"
  /** Sent only to the member whose account was suspended. The partner gets partner_ended. */
  | "account_suspended";

/** What one member is told about the other. Never an account id. */
export interface PartnerInfo {
  gender: Gender;
  /** How many times the partner has been thanked. */
  thanks: number;
}

export type ServerMessage =
  /**
   * `accountId` is the account's own id, so the app can show it to its owner (to quote when
   * writing to support). `suspended` is present (and true) only for a suspended account.
   */
  | { type: "auth_ok"; accountId: string; suspended?: true }
  | { type: "presence"; online: number | null }
  | { type: "queued" }
  | { type: "queue_left" }
  | { type: "matched"; chatId: string; kind: Kind; yourRole: Role | null; partner: PartnerInfo }
  | { type: "chat_resumed"; chatId: string; kind: Kind; yourRole: Role | null; partner: PartnerInfo }
  | { type: "message"; chatId: string; messageId: string; text: string; sentAt: number }
  | { type: "message_ack"; clientMessageId: string; messageId: string; sentAt: number }
  | { type: "partner_typing"; chatId: string }
  | { type: "partner_away"; chatId: string; graceSeconds: number }
  | { type: "partner_back"; chatId: string }
  | { type: "thanks_sent"; chatId: string }
  | { type: "you_were_thanked"; chatId: string }
  | { type: "help_suggested"; chatId: string; level: HelpLevel }
  | { type: "report_received"; chatId: string }
  | { type: "blocked"; chatId: string }
  | { type: "chat_ended"; chatId: string; reason: ChatEndReason }
  /** The answer to delete_account. The server then closes the socket (CLOSE_CODES.accountDeleted). */
  | { type: "account_deleted" }
  | { type: "error"; code: ErrorCode; clientMessageId?: string };

/** WebSocket close codes used by the server. */
export const CLOSE_CODES = {
  authFailed: 4001,
  replaced: 4002,
  /** After account_deleted. The token no longer exists: the app must not reconnect with it. */
  accountDeleted: 4003,
  /**
   * The standard WebSocket code "Try Again Later". The server could not reach its database, so
   * it closes the socket without an error message and the app reconnects with its usual
   * backoff. It is deliberately NOT auth_failed: that would make the app throw its token away.
   */
  tryAgainLater: 1013,
} as const;

export type ParseResult =
  | { ok: true; message: ClientMessage }
  | { ok: false; code: "invalid_json" | "invalid_message" };

export function parseClientMessage(raw: string): ParseResult {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, code: "invalid_json" };
  }
  const result = clientMessageSchema.safeParse(json);
  if (!result.success) return { ok: false, code: "invalid_message" };
  return { ok: true, message: result.data };
}
