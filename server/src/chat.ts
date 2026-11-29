import { randomUUID } from "node:crypto";
import type { ErrorCode, Gender, HelpLevel, Kind, Role } from "./protocol.js";

// This module must never store or log message text. Chats hold ids, roles and badges only.

export const MAX_TEXT_LENGTH = 1000;

export interface ChatMember {
  readonly accountId: string;
  readonly role: Role | null;
  readonly gender: Gender;
  /** The member's thanksCount, shown to the partner. Kept current while the chat is active. */
  thanks: number;
  /**
   * The highest help_suggested level sent to this member in this chat. help_suggested goes out
   * at most once per level, and never "concern" after "intent".
   */
  helpLevel?: HelpLevel;
}

export interface Chat {
  readonly id: string;
  readonly kind: Kind;
  readonly members: readonly [ChatMember, ChatMember];
  /** True once the venter or seeker has thanked the other member. Allowed once per chat. */
  thanked: boolean;
}

/** Active chats. An account is in at most one chat. */
export class ChatRegistry {
  private readonly byId = new Map<string, Chat>();
  private readonly byAccount = new Map<string, Chat>();

  create(kind: Kind, a: ChatMember, b: ChatMember): Chat {
    if (a.accountId === b.accountId) throw new Error("a chat needs two different accounts");
    if (this.byAccount.has(a.accountId) || this.byAccount.has(b.accountId)) {
      throw new Error("account is already in a chat");
    }
    const chat: Chat = { id: randomUUID(), kind, members: [a, b], thanked: false };
    this.byId.set(chat.id, chat);
    this.byAccount.set(a.accountId, chat);
    this.byAccount.set(b.accountId, chat);
    return chat;
  }

  get(chatId: string): Chat | undefined {
    return this.byId.get(chatId);
  }

  ofAccount(accountId: string): Chat | undefined {
    return this.byAccount.get(accountId);
  }

  /** Returns the chat only if it exists and the account is one of its two members. */
  getForMember(chatId: string, accountId: string): Chat | undefined {
    const chat = this.byId.get(chatId);
    if (!chat || !chat.members.some((m) => m.accountId === accountId)) return undefined;
    return chat;
  }

  end(chatId: string): Chat | undefined {
    const chat = this.byId.get(chatId);
    if (!chat) return undefined;
    this.byId.delete(chatId);
    for (const member of chat.members) this.byAccount.delete(member.accountId);
    return chat;
  }
}

export function memberOf(chat: Chat, accountId: string): ChatMember {
  const [a, b] = chat.members;
  return a.accountId === accountId ? a : b;
}

export function partnerOf(chat: Chat, accountId: string): ChatMember {
  const [a, b] = chat.members;
  return a.accountId === accountId ? b : a;
}

// ---------- thanks ----------

/**
 * Only the person who was helped can thank: the venter (venting) or the seeker
 * (opinion, advice). Boredom has no roles, so nobody can thank there.
 */
export function canThank(role: Role | null): boolean {
  return role === "venter" || role === "seeker";
}

export interface EndedChatMember {
  readonly accountId: string;
  readonly role: Role | null;
}

/** What is remembered about an ended chat: the two account ids and roles. No message content. */
export interface EndedChat {
  readonly chatId: string;
  readonly members: readonly [EndedChatMember, EndedChatMember];
  readonly endedAt: number;
  thanked: boolean;
}

/** Short-lived, in-memory record of ended chats, so the partner can still be thanked for a while. */
export class EndedChatLog {
  private readonly windowMs: number;
  private readonly byId = new Map<string, EndedChat>();

  constructor(windowMs: number) {
    this.windowMs = windowMs;
  }

  get size(): number {
    return this.byId.size;
  }

  add(chat: Chat, now: number): void {
    const [a, b] = chat.members;
    this.byId.set(chat.id, {
      chatId: chat.id,
      members: [
        { accountId: a.accountId, role: a.role },
        { accountId: b.accountId, role: b.role },
      ],
      endedAt: now,
      thanked: chat.thanked,
    });
  }

  get(chatId: string): EndedChat | undefined {
    return this.byId.get(chatId);
  }

  isExpired(record: EndedChat, now: number): boolean {
    return now - record.endedAt > this.windowMs;
  }

  /** Forgets every record older than the window. */
  prune(now: number): void {
    for (const [chatId, record] of this.byId) {
      if (this.isExpired(record, now)) this.byId.delete(chatId);
    }
  }
}

// ---------- text rules ----------

const LINK_PATTERNS: readonly RegExp[] = [
  /https?:\/\//i,
  /\bwww\./i,
  // Domain-like: one or more labels, a dot, then a 2+ letter ending (example.com, t.me/x, a@b.org).
  /\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/i,
];

export function containsLink(text: string): boolean {
  return LINK_PATTERNS.some((pattern) => pattern.test(text));
}

export type TextResult = { ok: true; text: string } | { ok: false; code: ErrorCode };

/** Trims the text and checks its length (1 to 1000 characters). */
export function validateLength(raw: string): TextResult {
  const text = raw.trim();
  const length = [...text].length;
  if (length === 0) return { ok: false, code: "text_empty" };
  if (length > MAX_TEXT_LENGTH) return { ok: false, code: "text_too_long" };
  return { ok: true, text };
}

/** Trims the text and checks length (1 to 1000 characters) and the no-links rule. */
export function validateMessageText(raw: string): TextResult {
  const checked = validateLength(raw);
  if (!checked.ok) return checked;
  if (containsLink(checked.text)) return { ok: false, code: "links_not_allowed" };
  return checked;
}

// ---------- safety filter hook ----------

/**
 * `selfHarm` is set when the text carries a self-harm signal, with its level. It never blocks
 * by itself: the server sends help_suggested to the sender, whether or not the message was allowed.
 */
export type FilterResult =
  | { allowed: true; selfHarm?: HelpLevel }
  | { allowed: false; code: ErrorCode; selfHarm?: HelpLevel };

/** Decides whether a message may be relayed. Implementations must not store or log the text. */
export interface MessageFilter {
  /**
   * Optional instant, local checks. The server runs them before the links rule, so a phone
   * number or an email address is reported as personal information and not as a link.
   */
  precheck?(text: string): FilterResult;
  /** Every check, including slow ones (a network call). */
  check(text: string): Promise<FilterResult>;
}

/** Allows everything. The server's real filter is in ./safety/filter.ts; tests use this one. */
export const passThroughFilter: MessageFilter = {
  async check(): Promise<FilterResult> {
    return { allowed: true };
  },
};
