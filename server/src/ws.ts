import { randomUUID } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import type { RawData, WebSocket } from "ws";
import { authenticate, utcDay, type Account, type AccountStore } from "./accounts.js";
import type { BlockStore } from "./blocks.js";
import {
  canThank,
  ChatRegistry,
  containsLink,
  EndedChatLog,
  memberOf,
  partnerOf,
  validateLength,
  type Chat,
  type EndedChatMember,
  type MessageFilter,
} from "./chat.js";
import { MESSAGE_RATE_LIMIT, REPORT_RATE_LIMIT, SUSPENSION_RULE, TYPING_RATE_LIMIT } from "./config.js";
import { MatchQueue, validateJoin, type CanMatch, type QueueEntry } from "./matching.js";
import {
  CLOSE_CODES,
  parseClientMessage,
  type BlockPartnerMessage,
  type ChatEndReason,
  type ClientMessage,
  type EndChatMessage,
  type ErrorCode,
  type HelpLevel,
  type JoinQueueMessage,
  type ReportMessage,
  type SendMessageMessage,
  type ServerMessage,
  type ThankPartnerMessage,
  type TypingMessage,
} from "./protocol.js";
import { storeErrorCode } from "./db/errors.js";
import { SlidingWindow } from "./rate-limit.js";
import type { Report, ReportedMessage, ReportStore } from "./reports.js";
import { MessageSeals } from "./seals.js";

// PRIVACY: message text passes through this module and must never be stored or logged.
// Log entries may contain event types, ids and error codes only.

const SOCKET_OPEN = 1;

interface Connection {
  readonly socket: WebSocket;
  /** null until the auth message has been accepted. */
  accountId: string | null;
  closed: boolean;
  alive: boolean;
  authTimer: NodeJS.Timeout | null;
  /** Messages of one connection are handled one at a time, in order. */
  chain: Promise<void>;
  readonly messageWindow: SlidingWindow;
  readonly typingWindow: SlidingWindow;
  /** The account's thanksCount, read at auth and kept current while connected. */
  thanks: number;
  /** The last online value sent to this connection. undefined = nothing sent yet. */
  lastPresence: number | null | undefined;
  /** Read at auth, and kept current when the account is suspended or unsuspended. */
  suspended: boolean;
}

/** A chat member whose connection dropped and who may still come back. */
interface AwayState {
  readonly chatId: string;
  readonly timer: NodeJS.Timeout;
}

/** A chat that ended while this member was away. Delivered as chat_ended at their next auth. */
interface MissedEnd {
  readonly chatId: string;
  readonly reason: ChatEndReason;
  readonly at: number;
}

export interface HubOptions {
  readonly accounts: AccountStore;
  readonly filter: MessageFilter;
  readonly canMatch: CanMatch;
  readonly log: FastifyBaseLogger;
  readonly authTimeoutMs: number;
  /** Below this many authenticated connections, presence carries `online: null`. */
  readonly onlineDisplayMin: number;
  /** How long a chat waits for a disconnected member. */
  readonly graceMs: number;
  /** How long after a chat ends its members can still thank, report or block. */
  readonly afterChatWindowMs: number;
  readonly reports: ReportStore;
  readonly blocks: BlockStore;
}

/** Where a member's chat is: still active, or ended within the window. */
interface ChatForAction {
  readonly partnerId: string;
  /** The active chat, or undefined if it has ended. */
  readonly active: Chat | undefined;
}

/** Owns every WebSocket connection, the match queue and the active chats. */
export class Hub {
  private readonly accounts: AccountStore;
  private readonly filter: MessageFilter;
  private readonly log: FastifyBaseLogger;
  private readonly authTimeoutMs: number;
  private readonly onlineDisplayMin: number;
  private readonly graceMs: number;
  private readonly afterChatWindowMs: number;
  private readonly reports: ReportStore;
  private readonly blocks: BlockStore;
  /** Seals of relayed messages, so a reported transcript can be verified. Never the text. */
  private readonly seals: MessageSeals;
  private readonly queue: MatchQueue;
  private readonly chats = new ChatRegistry();
  private readonly ended: EndedChatLog;
  private readonly all = new Set<Connection>();
  /** The single active connection of each authenticated account. */
  private readonly byAccount = new Map<string, Connection>();
  /** Chat members inside their reconnect grace period, by account id. */
  private readonly away = new Map<string, AwayState>();
  private readonly missedEnds = new Map<string, MissedEnd>();
  /**
   * Accounts deleted a moment ago, with the time. Their last partner can still report or block
   * them for the usual window, and the server must then know that the account is gone. Kept as
   * long as the ended chats are (afterChatWindowMs), in memory only.
   */
  private readonly deleted = new Map<string, number>();
  private heartbeat: NodeJS.Timeout | null = null;
  private presenceTimer: NodeJS.Timeout | null = null;

  constructor(options: HubOptions) {
    this.accounts = options.accounts;
    this.filter = options.filter;
    this.log = options.log;
    this.authTimeoutMs = options.authTimeoutMs;
    this.onlineDisplayMin = options.onlineDisplayMin;
    this.graceMs = options.graceMs;
    this.afterChatWindowMs = options.afterChatWindowMs;
    this.reports = options.reports;
    this.blocks = options.blocks;
    this.seals = new MessageSeals(options.afterChatWindowMs);
    // A blocked pair is never matched, whoever blocked whom.
    const extraRule = options.canMatch;
    this.queue = new MatchQueue(
      (a, b) => !this.blocks.isBlocked(a.accountId, b.accountId) && extraRule(a, b),
    );
    this.ended = new EndedChatLog(options.afterChatWindowMs);
  }

  handleConnection(socket: WebSocket): void {
    const conn: Connection = {
      socket,
      accountId: null,
      closed: false,
      alive: true,
      authTimer: null,
      chain: Promise.resolve(),
      messageWindow: new SlidingWindow(MESSAGE_RATE_LIMIT.max, MESSAGE_RATE_LIMIT.windowMs),
      typingWindow: new SlidingWindow(TYPING_RATE_LIMIT.max, TYPING_RATE_LIMIT.windowMs),
      thanks: 0,
      lastPresence: undefined,
      suspended: false,
    };
    this.all.add(conn);

    conn.authTimer = setTimeout(() => {
      if (conn.accountId === null) this.reject(conn, "auth_timeout", CLOSE_CODES.authFailed);
    }, this.authTimeoutMs);

    socket.on("message", (data, isBinary) => {
      conn.chain = conn.chain
        .then(() => this.handleRaw(conn, data, isBinary))
        .catch((err: unknown) => {
          // Only the error name: an error message could quote user input.
          this.log.error({
            event: "handler_error",
            errorName: err instanceof Error ? err.name : "unknown",
          });
        });
    });
    socket.on("pong", () => {
      conn.alive = true;
    });
    socket.on("error", () => {
      // A "close" event always follows; cleanup happens there.
    });
    socket.on("close", () => {
      this.teardown(conn);
    });
  }

  /** Pings every socket and terminates the ones that did not answer the previous ping. */
  startHeartbeat(intervalMs: number): void {
    this.heartbeat = setInterval(() => {
      for (const conn of this.all) {
        if (!conn.alive) {
          conn.socket.terminate();
          continue;
        }
        conn.alive = false;
        conn.socket.ping();
      }
    }, intervalMs);
    this.heartbeat.unref();
  }

  /** Re-sends the online count to connections whose value changed, and forgets old records. */
  startPresence(intervalMs: number): void {
    this.presenceTimer = setInterval(() => {
      this.broadcastPresence();
      this.forgetOldRecords(Date.now());
    }, intervalMs);
    this.presenceTimer.unref();
  }

  stop(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.presenceTimer) clearInterval(this.presenceTimer);
    this.heartbeat = null;
    this.presenceTimer = null;
    for (const conn of [...this.all]) {
      // "handover" skips the grace period: nothing should start timers during shutdown.
      this.teardown(conn, { handover: true });
      conn.socket.terminate();
    }
    for (const state of this.away.values()) clearTimeout(state.timer);
    this.away.clear();
  }

  // ---------- incoming ----------

  private async handleRaw(conn: Connection, data: RawData, isBinary: boolean): Promise<void> {
    if (conn.closed) return;

    const parsed = isBinary
      ? ({ ok: false, code: "invalid_message" } as const)
      : parseClientMessage(rawToString(data));

    if (conn.accountId === null) {
      // The first message must be a valid auth message. Anything else closes the socket.
      if (!parsed.ok || parsed.message.type !== "auth") {
        this.reject(conn, "not_authenticated", CLOSE_CODES.authFailed);
        return;
      }
      await this.handleAuth(conn, parsed.message.token);
      return;
    }

    if (!parsed.ok) {
      this.sendError(conn, parsed.code);
      return;
    }
    await this.dispatch(conn, conn.accountId, parsed.message);
  }

  private async handleAuth(conn: Connection, token: string): Promise<void> {
    // The auth message is here, so the wait for it is over. Without this, a database that
    // takes a few seconds to answer (it was asleep) would end the sign-in as "auth_timeout".
    if (conn.authTimer) clearTimeout(conn.authTimer);
    conn.authTimer = null;

    let account: Account | undefined;
    try {
      account = await authenticate(this.accounts, token);
      // The day of this sign-in: a date, never a time, and written at most once per day.
      const today = utcDay(new Date());
      if (account !== undefined && account.lastSeenAt !== today) {
        await this.accounts.markSeen(account.id, today);
      }
      // Before the account can join the queue: its blocks, for matching.
      if (account !== undefined) await this.blocks.load(account.id);
    } catch (err) {
      // Not auth_failed: the token may be perfectly good, and the app must keep it.
      return this.storeFailed(conn, "auth", err);
    }
    if (conn.closed) return;
    if (account === undefined) {
      this.reject(conn, "auth_failed", CLOSE_CODES.authFailed);
      return;
    }
    const accountId = account.id;

    // One active connection per account: the new one replaces the old one. If the account is
    // in a chat, the chat is handed over to the new connection without a grace period.
    const previous = this.byAccount.get(accountId);
    if (previous) {
      this.log.info({ event: "connection_replaced", accountId });
      this.sendError(previous, "replaced");
      this.teardown(previous, { handover: true });
      previous.socket.close(CLOSE_CODES.replaced, "replaced");
    }

    conn.accountId = accountId;
    conn.thanks = account.thanksCount;
    conn.suspended = account.suspended;
    this.byAccount.set(accountId, conn);
    this.send(
      conn,
      account.suspended ? { type: "auth_ok", accountId, suspended: true } : { type: "auth_ok", accountId },
    );
    this.sendPresence(conn);
    this.log.info({ event: "authenticated", accountId });

    this.resumeChat(conn, accountId);
  }

  /** After auth: puts the account back into its chat, or tells it the chat ended meanwhile. */
  private resumeChat(conn: Connection, accountId: string): void {
    const chat = this.chats.ofAccount(accountId);
    if (!chat) {
      const missed = this.missedEnds.get(accountId);
      if (!missed) return;
      this.missedEnds.delete(accountId);
      if (Date.now() - missed.at <= this.afterChatWindowMs) {
        this.send(conn, { type: "chat_ended", chatId: missed.chatId, reason: missed.reason });
      }
      return;
    }

    const wasAway = this.away.get(accountId);
    if (wasAway) {
      clearTimeout(wasAway.timer);
      this.away.delete(accountId);
    }

    const me = memberOf(chat, accountId);
    const partner = partnerOf(chat, accountId);
    this.send(conn, {
      type: "chat_resumed",
      chatId: chat.id,
      kind: chat.kind,
      yourRole: me.role,
      partner: { gender: partner.gender, thanks: partner.thanks },
    });
    if (wasAway) {
      const partnerConn = this.byAccount.get(partner.accountId);
      if (partnerConn) this.send(partnerConn, { type: "partner_back", chatId: chat.id });
    }
    this.log.info({ event: "chat_resumed", chatId: chat.id, accountId });
  }

  private async dispatch(conn: Connection, accountId: string, message: ClientMessage): Promise<void> {
    switch (message.type) {
      case "auth":
        this.sendError(conn, "already_authenticated");
        return;
      case "join_queue":
        this.handleJoinQueue(conn, accountId, message);
        return;
      case "leave_queue":
        this.queue.remove(accountId);
        this.send(conn, { type: "queue_left" });
        return;
      case "send_message":
        await this.handleSendMessage(conn, accountId, message);
        return;
      case "typing":
        this.handleTyping(conn, accountId, message);
        return;
      case "thank_partner":
        await this.handleThankPartner(conn, accountId, message);
        return;
      case "end_chat":
        this.handleEndChat(conn, accountId, message);
        return;
      case "report":
        await this.handleReport(conn, accountId, message);
        return;
      case "block_partner":
        await this.handleBlockPartner(conn, accountId, message);
        return;
      case "delete_account":
        await this.handleDeleteAccount(conn, accountId);
        return;
    }
  }

  private handleJoinQueue(conn: Connection, accountId: string, message: JoinQueueMessage): void {
    const entry: QueueEntry = {
      accountId,
      kind: message.kind,
      role: message.role ?? null,
      gender: message.gender,
      sameGenderOnly: message.sameGenderOnly,
    };

    if (conn.suspended) return this.sendError(conn, "account_suspended");
    const invalid = validateJoin(entry);
    if (invalid) return this.sendError(conn, invalid);
    if (this.chats.ofAccount(accountId)) return this.sendError(conn, "already_in_chat");
    if (this.queue.has(accountId)) return this.sendError(conn, "already_in_queue");

    // Skip any partner without a live connection (should not happen: a disconnect leaves the queue).
    let partner = this.queue.add(entry);
    while (partner && !this.byAccount.has(partner.accountId)) {
      partner = this.queue.add(entry);
    }
    const partnerConn = partner ? this.byAccount.get(partner.accountId) : undefined;
    if (!partner || !partnerConn) {
      this.send(conn, { type: "queued" });
      this.log.info({ event: "queued", accountId, kind: entry.kind });
      return;
    }

    const chat = this.chats.create(
      entry.kind,
      { accountId, role: entry.role, gender: entry.gender, thanks: conn.thanks },
      {
        accountId: partner.accountId,
        role: partner.role,
        gender: partner.gender,
        thanks: partnerConn.thanks,
      },
    );
    // Each side learns only the partner's gender badge and thanks count, never the account id.
    this.send(conn, {
      type: "matched",
      chatId: chat.id,
      kind: chat.kind,
      yourRole: entry.role,
      partner: { gender: partner.gender, thanks: partnerConn.thanks },
    });
    this.send(partnerConn, {
      type: "matched",
      chatId: chat.id,
      kind: chat.kind,
      yourRole: partner.role,
      partner: { gender: entry.gender, thanks: conn.thanks },
    });
    this.log.info({ event: "matched", chatId: chat.id, kind: chat.kind });
  }

  private async handleSendMessage(
    conn: Connection,
    accountId: string,
    message: SendMessageMessage,
  ): Promise<void> {
    const { chatId, clientMessageId } = message;
    const fail = (code: ErrorCode): void => this.sendError(conn, code, clientMessageId);

    if (!conn.messageWindow.allow(Date.now())) return fail("rate_limited");
    const before = this.chats.getForMember(chatId, accountId);
    if (!before) return fail("not_in_chat");
    // Messages are never stored or queued, so nothing can be delivered to an absent partner.
    if (this.away.has(partnerOf(before, accountId).accountId)) return fail("partner_away");

    const checked = validateLength(message.text);
    if (!checked.ok) return fail(checked.code);

    // Order of the content checks: the filter's local layers (word list, then personal
    // information), then the links rule, then the filter's slow layer (moderation API).
    const local = this.filter.precheck?.(checked.text);
    if (local && !local.allowed) {
      if (local.selfHarm) this.suggestHelp(conn, before, accountId, local.selfHarm);
      return fail(local.code);
    }
    if (containsLink(checked.text)) return fail("links_not_allowed");

    const verdict = await this.filter.check(checked.text);

    // The chat may have ended, or the partner may have dropped, while the filter was running.
    const chat = this.chats.getForMember(chatId, accountId);
    if (conn.closed || !chat) return fail("not_in_chat");
    if (!verdict.allowed) {
      if (verdict.selfHarm) this.suggestHelp(conn, chat, accountId, verdict.selfHarm);
      return fail(verdict.code);
    }
    const partnerConn = this.byAccount.get(partnerOf(chat, accountId).accountId);
    if (!partnerConn) return fail("partner_away");

    const messageId = randomUUID();
    const sentAt = Date.now();
    this.send(partnerConn, { type: "message", chatId, messageId, text: checked.text, sentAt });
    this.send(conn, { type: "message_ack", clientMessageId, messageId, sentAt });
    // Only a seal is kept, never the text: it lets a later report prove the message is genuine.
    this.seals.seal(chatId, messageId, accountId, checked.text);
    this.log.debug({ event: "message_relayed", chatId, messageId });

    // A self-harm signal never blocks: the message was delivered like any other. Only the
    // sender is told that help is available. The partner learns nothing about it.
    if (verdict.selfHarm) this.suggestHelp(conn, chat, accountId, verdict.selfHarm);
  }

  /**
   * Sends help_suggested to this member: at most once per level per chat, and never "concern"
   * after "intent". So a chat sees at most "concern" then "intent", or "intent" alone.
   */
  private suggestHelp(conn: Connection, chat: Chat, accountId: string, level: HelpLevel): void {
    const member = memberOf(chat, accountId);
    if (member.helpLevel === "intent") return;
    if (member.helpLevel === "concern" && level === "concern") return;
    member.helpLevel = level;
    this.send(conn, { type: "help_suggested", chatId: chat.id, level });
    // No ids in this log line: it must not tie a person or a chat to a self-harm signal.
    this.log.info({ event: "help_suggested", level });
  }

  private handleTyping(conn: Connection, accountId: string, message: TypingMessage): void {
    // Over the limit: dropped silently, with no error.
    if (!conn.typingWindow.allow(Date.now())) return;
    const chat = this.chats.getForMember(message.chatId, accountId);
    if (!chat) return this.sendError(conn, "not_in_chat");
    const partnerConn = this.byAccount.get(partnerOf(chat, accountId).accountId);
    // Built from scratch: nothing the client sent besides the chat id reaches the partner.
    if (partnerConn) this.send(partnerConn, { type: "partner_typing", chatId: chat.id });
  }

  private async handleThankPartner(
    conn: Connection,
    accountId: string,
    message: ThankPartnerMessage,
  ): Promise<void> {
    const { chatId } = message;
    const active = this.chats.get(chatId);
    const endedRecord = active ? undefined : this.ended.get(chatId);
    const record: { members: readonly EndedChatMember[]; thanked: boolean } | undefined =
      active ?? endedRecord;

    // Unknown to the server: never existed, or already forgotten after the thanks window.
    if (!record) return this.sendError(conn, "thanks_expired");
    const me = record.members.find((m) => m.accountId === accountId);
    const partner = record.members.find((m) => m.accountId !== accountId);
    if (!me || !partner) return this.sendError(conn, "not_in_chat");
    if (endedRecord && this.ended.isExpired(endedRecord, Date.now())) {
      return this.sendError(conn, "thanks_expired");
    }
    if (!canThank(me.role)) return this.sendError(conn, "thanks_not_allowed");
    if (record.thanked) return this.sendError(conn, "already_thanked");

    // Set before the await so a second request cannot slip through.
    record.thanked = true;
    let newCount: number | undefined;
    try {
      newCount = await this.accounts.incrementThanks(partner.accountId);
    } catch (err) {
      // Nothing was counted, so the thanks can be sent again after reconnecting.
      record.thanked = false;
      return this.storeFailed(conn, "thanks", err);
    }

    // Keep the in-memory copies of the count current.
    const liveChat = this.chats.get(chatId);
    if (liveChat) memberOf(liveChat, partner.accountId).thanks += 1;
    const partnerConn = this.byAccount.get(partner.accountId);
    if (partnerConn) {
      partnerConn.thanks = newCount ?? partnerConn.thanks + 1;
      this.send(partnerConn, { type: "you_were_thanked", chatId });
    }
    this.send(conn, { type: "thanks_sent", chatId });
    this.log.info({ event: "thanked", chatId });
  }

  private handleEndChat(conn: Connection, accountId: string, message: EndChatMessage): void {
    const chat = this.chats.getForMember(message.chatId, accountId);
    if (!chat) return this.sendError(conn, "not_in_chat");
    this.endChat(chat, "ended", (id) => (id === accountId ? "you_ended" : "partner_ended"));
  }

  // ---------- report and block ----------

  /**
   * Finds the member's chat for a report or a block: active, or ended within the window.
   * Returns an error code if it is unknown, too old, or the account was not a member.
   */
  private chatForAction(
    chatId: string,
    accountId: string,
    expiredCode: "report_expired" | "block_expired",
  ): ChatForAction | ErrorCode {
    const active = this.chats.get(chatId);
    if (active) {
      if (!active.members.some((m) => m.accountId === accountId)) return "not_in_chat";
      return { partnerId: partnerOf(active, accountId).accountId, active };
    }
    const record = this.ended.get(chatId);
    // Unknown to the server: never existed, or forgotten after the window.
    if (!record) return expiredCode;
    const partner = record.members.find((m) => m.accountId !== accountId);
    if (!record.members.some((m) => m.accountId === accountId) || !partner) return "not_in_chat";
    if (this.ended.isExpired(record, Date.now())) return expiredCode;
    return { partnerId: partner.accountId, active: undefined };
  }

  private async handleReport(conn: Connection, accountId: string, message: ReportMessage): Promise<void> {
    const { chatId, reason } = message;
    const found = this.chatForAction(chatId, accountId, "report_expired");
    if (typeof found === "string") return this.sendError(conn, found);
    const { partnerId } = found;
    // The partner deleted their account after the chat. The report is still taken, with its
    // evidence: deleting an account must not be a way to escape a report. It names no account.
    const partnerDeleted = this.deleted.has(partnerId);

    const now = Date.now();
    try {
      if (await this.reports.hasReport(accountId, chatId)) return this.sendError(conn, "already_reported");
      // The daily limit is counted from the stored reports, so a restart does not reset it.
      const recent = await this.reports.countReportsByReporterAfter(accountId, now - REPORT_RATE_LIMIT.windowMs);
      if (recent >= REPORT_RATE_LIMIT.max) return this.sendError(conn, "rate_limited");
    } catch (err) {
      return this.storeFailed(conn, "report", err);
    }

    // Keep only messages whose text matches the seal made when they were relayed.
    const members = [accountId, partnerId];
    const verified: ReportedMessage[] = [];
    const seen = new Set<string>();
    let unverifiedCount = 0;
    for (const { messageId, text } of message.messages) {
      if (seen.has(messageId)) continue;
      seen.add(messageId);
      const sender = this.seals.verify(chatId, messageId, text, members, now);
      if (sender === null) {
        unverifiedCount += 1;
        continue;
      }
      verified.push({ messageId, from: sender === partnerId ? "reported" : "reporter", text });
    }

    // Evidence: at least one verified message written by the reported person. Only reports with
    // evidence can suspend automatically, so invented accusations cannot suspend anyone.
    const hasEvidence = verified.some((m) => m.from === "reported");
    // A "minor" report without evidence cannot suspend, but the admin must see it first.
    const priority = reason === "minor" && !hasEvidence;

    let report: Report;
    try {
      report = await this.reports.add({
        reportedAccountId: partnerDeleted ? null : partnerId,
        reporterAccountId: accountId,
        chatId,
        reason,
        messages: verified,
        unverifiedCount,
        hasEvidence,
        priority,
        createdAt: now,
      });
    } catch (err) {
      // Nothing was stored, the chat goes on, and nothing is confirmed: the app can report again
      // after reconnecting.
      return this.storeFailed(conn, "report", err);
    }

    // Reporting also blocks the partner and ends the chat if it is still active. The block holds
    // in this server even if saving it fails; then the socket is closed at the end, below.
    let failure: { operation: string; err: unknown } | undefined;
    try {
      // A deleted account cannot be matched again: there is nothing to block.
      if (!partnerDeleted) await this.blocks.block(accountId, partnerId);
    } catch (err) {
      failure = { operation: "block", err };
    }
    const active = this.chats.get(chatId);
    if (active) this.endChat(active, "reported", (id) => (id === accountId ? "you_ended" : "partner_ended"));
    this.send(conn, { type: "report_received", chatId });
    // No account ids: the log must not tie a reporter to a report.
    this.log.info({
      event: "report_received",
      reportId: report.id,
      reason,
      verified: verified.length,
      unverifiedCount,
      hasEvidence,
      priority,
    });

    // A report without evidence never suspends, and is never counted toward a suspension.
    // A deleted account cannot be suspended.
    if (hasEvidence && !partnerDeleted) {
      try {
        if (reason === "minor") {
          await this.suspendAccount(partnerId, "minor");
        } else {
          const reporters = await this.reports.countDistinctReportersWithEvidence(
            partnerId,
            now - SUSPENSION_RULE.windowMs,
          );
          if (reporters >= SUSPENSION_RULE.distinctReporters) {
            await this.suspendAccount(partnerId, "distinct_reporters");
          }
        }
      } catch (err) {
        // The report itself is stored and was confirmed. Only the automatic suspension did not
        // happen: the admin still sees the report.
        failure ??= { operation: "suspend", err };
      }
    }
    if (failure) this.storeFailed(conn, failure.operation, failure.err);
  }

  private async handleBlockPartner(conn: Connection, accountId: string, message: BlockPartnerMessage): Promise<void> {
    const { chatId } = message;
    const found = this.chatForAction(chatId, accountId, "block_expired");
    if (typeof found === "string") return this.sendError(conn, found);
    if (this.deleted.has(found.partnerId)) {
      // The partner deleted their account: they can never be matched again, so nothing is saved.
      this.send(conn, { type: "blocked", chatId });
      return;
    }

    let saveError: unknown;
    let saved = true;
    try {
      await this.blocks.block(accountId, found.partnerId);
    } catch (err) {
      saved = false;
      saveError = err;
    }
    // The block holds in this server either way, so the chat ends as the user asked. The partner
    // is told only that the chat ended, never that they were blocked.
    const active = this.chats.get(chatId);
    if (active) {
      this.endChat(active, "blocked", (id) => (id === accountId ? "you_ended" : "partner_ended"));
    }
    if (!saved) {
      // Not saved: no confirmation. After reconnecting, the app can block again (harmless).
      return this.storeFailed(conn, "block", saveError);
    }
    this.send(conn, { type: "blocked", chatId });
    this.log.info({ event: "blocked", chatId });
  }

  // ---------- account deletion ----------

  /**
   * Deletes the account of this connection for good (docs/protocol.md, "Deleting the account").
   *
   * What goes: the account's queue entry and its chat (the partner is told only that the chat
   * ended), its row (id, token hash, dates, thanks, suspension), every block it made or
   * received, and its id in every report.
   *
   * What stays, on purpose: the reports themselves. Reports this account MADE are about other
   * people. Reports made ABOUT it keep their text until the usual retention period ends, so an
   * abuser cannot erase the evidence by deleting the account; after that they are deleted
   * entirely (ReportStore.deleteTextBefore). Neither kind names the deleted account any more.
   */
  private async handleDeleteAccount(conn: Connection, accountId: string): Promise<void> {
    try {
      await this.removeAccount(accountId, conn, "owner");
    } catch (err) {
      // Nothing was deleted and nothing is confirmed: the app keeps its token and can ask again
      // after reconnecting.
      return this.storeFailed(conn, "delete_account", err);
    }
  }

  /**
   * The same deletion, asked for by the account's owner in an email that quotes the account id
   * (the admin route). A phone still signed in to the account is told, and wipes itself.
   * Returns false if there is no such account. Rejects when the store cannot be reached.
   */
  async deleteAccountById(accountId: string): Promise<boolean> {
    return this.removeAccount(accountId, undefined, "admin");
  }

  /**
   * The cleanup job: deletes accounts that have not signed in since before `beforeDay`
   * ("YYYY-MM-DD"), at most `limit` in one call, each exactly as delete_account would. An
   * account that is connected right now is never touched, whatever its stored date says.
   * Returns how many were deleted. Rejects when the store cannot be reached; the accounts
   * deleted before that stay deleted.
   */
  async deleteInactiveAccounts(beforeDay: string, limit: number): Promise<number> {
    let deleted = 0;
    for (const accountId of await this.accounts.listInactive(beforeDay, limit)) {
      if (this.byAccount.has(accountId) || this.chats.ofAccount(accountId)) continue;
      if (await this.removeAccount(accountId, undefined, "inactivity")) deleted += 1;
    }
    return deleted;
  }

  /** Returns false if the account did not exist. Rejects, with nothing deleted, if the store fails. */
  private async removeAccount(
    accountId: string,
    conn: Connection | undefined,
    by: "owner" | "admin" | "inactivity",
  ): Promise<boolean> {
    // From this moment the last partner's report or block treats the account as gone.
    this.deleted.set(accountId, Date.now());
    this.leaveEverything(accountId);

    let existed: boolean;
    try {
      // The decisive step. In PostgreSQL this one statement also deletes the account's blocks
      // and clears its id in the reports (foreign keys): all of it, or nothing.
      existed = await this.accounts.delete(accountId);
    } catch (err) {
      this.deleted.delete(accountId);
      throw err;
    }
    if (!existed && conn === undefined) {
      // The admin gave an id that is not an account: nothing happened.
      this.deleted.delete(accountId);
      return false;
    }
    try {
      // For stores without foreign keys (the in-memory ones), and the block store's memory copy.
      await this.reports.forgetAccount(accountId);
      await this.blocks.forgetAccount(accountId);
    } catch (err) {
      // The account row is gone, and in PostgreSQL its blocks and report ids went with it. The
      // deletion stands and is confirmed below.
      this.log.error({ event: "database_error", operation: "delete_account_cleanup", code: storeErrorCode(err) });
    }

    // A second connection may have signed in with the same token while the store was working.
    this.leaveEverything(accountId);
    const connections = new Set([conn, this.byAccount.get(accountId)]);
    // No account id: the log must not keep the id of an account that no longer exists.
    this.log.info({ event: "account_deleted", by });
    for (const each of connections) {
      if (!each) continue;
      this.send(each, { type: "account_deleted" });
      this.teardown(each, { handover: true, accountDeleted: true });
      each.socket.close(CLOSE_CODES.accountDeleted, "account_deleted");
    }
    return true;
  }

  /** Takes the account out of the queue and ends its chat. The partner learns only that it ended. */
  private leaveEverything(accountId: string): void {
    this.queue.remove(accountId);
    const chat = this.chats.ofAccount(accountId);
    if (chat) {
      this.endChat(chat, "account_deleted", (id) => (id === accountId ? "you_ended" : "partner_ended"));
    }
    this.missedEnds.delete(accountId);
  }

  // ---------- suspension ----------

  /**
   * Suspends an account: it cannot join the queue, its queue entry is removed, and its active
   * chat ends. Returns false if the account is unknown.
   */
  async suspendAccount(accountId: string, cause: "minor" | "distinct_reporters" | "admin"): Promise<boolean> {
    if (!(await this.accounts.setSuspended(accountId, true))) return false;
    const conn = this.byAccount.get(accountId);
    if (conn) {
      conn.suspended = true;
      if (this.queue.remove(accountId)) this.sendError(conn, "account_suspended");
    }
    const chat = this.chats.ofAccount(accountId);
    if (chat) {
      // The partner is not told why the chat ended.
      this.endChat(chat, "suspended", (id) => (id === accountId ? "account_suspended" : "partner_ended"));
    }
    this.log.info({ event: "account_suspended", accountId, cause });
    return true;
  }

  /** Lifts a suspension. Returns false if the account is unknown. */
  async unsuspendAccount(accountId: string): Promise<boolean> {
    if (!(await this.accounts.setSuspended(accountId, false))) return false;
    const conn = this.byAccount.get(accountId);
    if (conn) conn.suspended = false;
    this.log.info({ event: "account_unsuspended", accountId });
    return true;
  }

  // ---------- reconnect grace period ----------

  /** A chat member's connection dropped: keep the chat and wait for them to come back. */
  private memberWentAway(chat: Chat, accountId: string): void {
    const partner = partnerOf(chat, accountId);
    if (this.away.has(partner.accountId)) {
      // Nobody is left in the chat.
      this.endChat(chat, "both_away", () => "partner_disconnected");
      return;
    }

    const timer = setTimeout(() => {
      this.graceExpired(accountId, chat.id);
    }, this.graceMs);
    this.away.set(accountId, { chatId: chat.id, timer });

    const partnerConn = this.byAccount.get(partner.accountId);
    if (partnerConn) {
      this.send(partnerConn, {
        type: "partner_away",
        chatId: chat.id,
        graceSeconds: Math.round(this.graceMs / 1000),
      });
    }
    this.log.info({ event: "member_away", chatId: chat.id, accountId });
  }

  private graceExpired(accountId: string, chatId: string): void {
    const state = this.away.get(accountId);
    if (!state || state.chatId !== chatId) return;
    this.away.delete(accountId);
    const chat = this.chats.get(chatId);
    if (!chat) return;
    this.endChat(chat, "grace_expired", (id) =>
      id === accountId ? "reconnect_timeout" : "partner_disconnected",
    );
  }

  // ---------- presence ----------

  private onlineValue(): number | null {
    const online = this.byAccount.size;
    return online >= this.onlineDisplayMin ? online : null;
  }

  private sendPresence(conn: Connection): void {
    const online = this.onlineValue();
    conn.lastPresence = online;
    this.send(conn, { type: "presence", online });
  }

  private broadcastPresence(): void {
    const online = this.onlineValue();
    for (const conn of this.byAccount.values()) {
      if (conn.lastPresence === online) continue;
      conn.lastPresence = online;
      this.send(conn, { type: "presence", online });
    }
  }

  private forgetOldRecords(now: number): void {
    this.ended.prune(now);
    this.seals.prune(now);
    for (const [accountId, missed] of this.missedEnds) {
      if (now - missed.at > this.afterChatWindowMs) this.missedEnds.delete(accountId);
    }
    for (const [accountId, at] of this.deleted) {
      if (now - at > this.afterChatWindowMs) this.deleted.delete(accountId);
    }
  }

  // ---------- outgoing and cleanup ----------

  /**
   * Ends a chat. Each member is told with their own reason. A member who is away cannot be
   * told now, so the reason is kept and sent as chat_ended at their next auth.
   */
  private endChat(
    chat: Chat,
    cause: "ended" | "grace_expired" | "both_away" | "reported" | "blocked" | "suspended" | "account_deleted",
    reasonFor: (accountId: string) => ChatEndReason,
  ): void {
    const now = Date.now();
    this.chats.end(chat.id);
    // Only ids and roles are kept, so the partner can still be thanked, reported or blocked
    // for a while. The message seals are kept for the same time.
    this.ended.add(chat, now);
    this.seals.chatEnded(chat.id, now);

    for (const member of chat.members) {
      const state = this.away.get(member.accountId);
      if (state) {
        clearTimeout(state.timer);
        this.away.delete(member.accountId);
      }
      const reason = reasonFor(member.accountId);
      const conn = this.byAccount.get(member.accountId);
      if (conn) {
        this.send(conn, { type: "chat_ended", chatId: chat.id, reason });
      } else {
        this.missedEnds.set(member.accountId, { chatId: chat.id, reason, at: now });
      }
    }
    this.log.info({ event: "chat_ended", chatId: chat.id, cause });
  }

  private send(conn: Connection, message: ServerMessage): void {
    if (conn.socket.readyState !== SOCKET_OPEN) return;
    conn.socket.send(JSON.stringify(message));
  }

  private sendError(conn: Connection, code: ErrorCode, clientMessageId?: string): void {
    this.send(
      conn,
      clientMessageId === undefined
        ? { type: "error", code }
        : { type: "error", code, clientMessageId },
    );
    this.log.debug({ event: "error_sent", code, accountId: conn.accountId });
  }

  /** Sends an error, releases everything the connection held, and closes the socket. */
  /**
   * A store call failed: the database cannot be reached. The socket is closed with no error
   * message (there is no protocol message for this), and the app reconnects with its usual
   * backoff. PRIVACY: the log carries the error code only, never the error or its message.
   */
  private storeFailed(conn: Connection, operation: string, err: unknown): void {
    this.log.error({ event: "database_error", operation, code: storeErrorCode(err) });
    this.teardown(conn);
    conn.socket.close(CLOSE_CODES.tryAgainLater, "try_again_later");
  }

  private reject(conn: Connection, code: ErrorCode, closeCode: number): void {
    this.sendError(conn, code);
    this.teardown(conn);
    conn.socket.close(closeCode, code);
  }

  /**
   * Releases what the connection held. Safe to call more than once.
   * The queue entry is always removed. A chat is kept: its member becomes "away" for the
   * grace period, unless this is a handover to a new connection of the same account.
   * `accountDeleted`: the account no longer exists, so its id is not logged.
   */
  private teardown(conn: Connection, options: { handover?: boolean; accountDeleted?: boolean } = {}): void {
    if (conn.closed) return;
    conn.closed = true;
    if (conn.authTimer) clearTimeout(conn.authTimer);
    conn.authTimer = null;
    this.all.delete(conn);

    const accountId = conn.accountId;
    if (accountId === null || this.byAccount.get(accountId) !== conn) return;
    this.byAccount.delete(accountId);
    this.queue.remove(accountId);
    this.log.info(options.accountDeleted ? { event: "disconnected" } : { event: "disconnected", accountId });

    if (options.handover) return;
    const chat = this.chats.ofAccount(accountId);
    if (chat) this.memberWentAway(chat, accountId);
  }
}

function rawToString(data: RawData): string {
  if (Buffer.isBuffer(data)) return data.toString("utf8");
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  return Buffer.from(data).toString("utf8");
}
