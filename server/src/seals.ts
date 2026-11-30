import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Tamper-proof reports. The server never stores chat text, so a report's transcript comes from
// the reporter's phone. For every relayed message the server keeps a seal:
//   messageId -> HMAC-SHA256(secret, chatId|messageId|senderAccountId|text)
// A reported message counts only if its text reproduces the seal exactly.
//
// PRIVACY: only the seal is kept, never the text. A seal cannot be turned back into the text.
// The secret is random per server start and lives in memory only, so after a restart old
// messages can no longer be verified.

interface Seal {
  readonly chatId: string;
  readonly mac: Buffer;
}

export class MessageSeals {
  private readonly secret: Buffer;
  private readonly keepAfterEndMs: number;
  private readonly byMessage = new Map<string, Seal>();
  /** The message ids of each chat, so a whole chat can be forgotten at once. */
  private readonly byChat = new Map<string, Set<string>>();
  /** When each ended chat's seals are deleted. Active chats have no entry. */
  private readonly expiresAt = new Map<string, number>();

  constructor(keepAfterEndMs: number, secret: Buffer = randomBytes(32)) {
    this.keepAfterEndMs = keepAfterEndMs;
    this.secret = secret;
  }

  /** How many seals are kept. For tests. */
  get size(): number {
    return this.byMessage.size;
  }

  /** Records a relayed message. Call it once per message, with the text that was delivered. */
  seal(chatId: string, messageId: string, senderAccountId: string, text: string): void {
    this.byMessage.set(messageId, { chatId, mac: this.mac(chatId, messageId, senderAccountId, text) });
    const ids = this.byChat.get(chatId) ?? new Set<string>();
    ids.add(messageId);
    this.byChat.set(chatId, ids);
  }

  /** The chat ended: its seals are kept for the window after the end, then deleted. */
  chatEnded(chatId: string, now: number): void {
    if (this.byChat.has(chatId)) this.expiresAt.set(chatId, now + this.keepAfterEndMs);
  }

  /**
   * Checks a reported message. Returns the account id of the member who sent it, or null if the
   * message is unknown, belongs to another chat, has expired, or its text was changed.
   */
  verify(
    chatId: string,
    messageId: string,
    text: string,
    members: readonly string[],
    now: number,
  ): string | null {
    const seal = this.byMessage.get(messageId);
    if (!seal || seal.chatId !== chatId) return null;
    const expiry = this.expiresAt.get(chatId);
    if (expiry !== undefined && now > expiry) return null;
    for (const member of members) {
      if (timingSafeEqual(seal.mac, this.mac(chatId, messageId, member, text))) return member;
    }
    return null;
  }

  /** Deletes the seals of every chat that ended longer ago than the window. */
  prune(now: number): void {
    for (const [chatId, expiry] of this.expiresAt) {
      if (now <= expiry) continue;
      for (const messageId of this.byChat.get(chatId) ?? []) this.byMessage.delete(messageId);
      this.byChat.delete(chatId);
      this.expiresAt.delete(chatId);
    }
  }

  private mac(chatId: string, messageId: string, sender: string, text: string): Buffer {
    // Chat ids, message ids and account ids are UUIDs and never contain "|", so the joined
    // string is unambiguous: the text is always the last field.
    return createHmac("sha256", this.secret).update(`${chatId}|${messageId}|${sender}|${text}`, "utf8").digest();
  }
}
