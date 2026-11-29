import { describe, expect, it } from "vitest";
import {
  canThank,
  ChatRegistry,
  containsLink,
  EndedChatLog,
  MAX_TEXT_LENGTH,
  validateMessageText,
} from "./chat.js";

describe("link rejection", () => {
  it.each([
    "شوف http://example.com",
    "HTTPS://EXAMPLE.COM/path",
    "www.example",
    "روح على example.com هسه",
    "site.co.uk",
    "t.me/someone",
    "راسلني على name@mail.org",
    "sub.domain.example.net",
  ])("rejects %s", (text) => {
    expect(containsLink(text)).toBe(true);
    expect(validateMessageText(text)).toEqual({ ok: false, code: "links_not_allowed" });
  });

  it.each([
    "مرحبا، شلونك اليوم؟",
    "السعر 3.5 دينار",
    "تمام... خلاص",
    "انتهى.بدأ",
    "hello. world",
    "ok, see you at 10.30",
  ])("allows %s", (text) => {
    expect(containsLink(text)).toBe(false);
    expect(validateMessageText(text).ok).toBe(true);
  });
});

describe("text length limits", () => {
  it("rejects empty and whitespace-only text", () => {
    expect(validateMessageText("")).toEqual({ ok: false, code: "text_empty" });
    expect(validateMessageText("   \n\t ")).toEqual({ ok: false, code: "text_empty" });
  });

  it("accepts 1 character and exactly 1000 characters", () => {
    expect(validateMessageText("ا")).toEqual({ ok: true, text: "ا" });
    const max = "ب".repeat(MAX_TEXT_LENGTH);
    expect(validateMessageText(max)).toEqual({ ok: true, text: max });
  });

  it("rejects 1001 characters", () => {
    expect(validateMessageText("ب".repeat(MAX_TEXT_LENGTH + 1))).toEqual({
      ok: false,
      code: "text_too_long",
    });
  });

  it("trims before measuring and returns the trimmed text", () => {
    expect(validateMessageText("  مرحبا  ")).toEqual({ ok: true, text: "مرحبا" });
    const padded = `   ${"ب".repeat(MAX_TEXT_LENGTH)}   `;
    expect(validateMessageText(padded).ok).toBe(true);
  });

  it("counts an emoji as one character", () => {
    expect(validateMessageText("😀".repeat(MAX_TEXT_LENGTH)).ok).toBe(true);
  });
});

describe("ChatRegistry", () => {
  const a = { accountId: "a", role: "listener", gender: "male", thanks: 0 } as const;
  const b = { accountId: "b", role: "venter", gender: "female", thanks: 0 } as const;

  it("gives a chat only to its members", () => {
    const chats = new ChatRegistry();
    const chat = chats.create("venting", a, b);
    expect(chats.getForMember(chat.id, "a")).toBe(chat);
    expect(chats.getForMember(chat.id, "b")).toBe(chat);
    expect(chats.getForMember(chat.id, "c")).toBeUndefined();
  });

  it("allows one active chat per account and frees both members on end", () => {
    const chats = new ChatRegistry();
    const chat = chats.create("venting", a, b);
    expect(() => chats.create("venting", a, { ...b, accountId: "c" })).toThrow();
    chats.end(chat.id);
    expect(chats.ofAccount("a")).toBeUndefined();
    expect(chats.ofAccount("b")).toBeUndefined();
    expect(chats.get(chat.id)).toBeUndefined();
  });
});

describe("thanks rules", () => {
  it("only the venter or the seeker may thank", () => {
    expect(canThank("venter")).toBe(true);
    expect(canThank("seeker")).toBe(true);
    expect(canThank("listener")).toBe(false);
    expect(canThank("giver")).toBe(false);
  });

  it("nobody may thank in boredom, which has no roles", () => {
    expect(canThank(null)).toBe(false);
  });
});

describe("EndedChatLog", () => {
  const WINDOW = 10 * 60 * 1000;
  const a = { accountId: "a", role: "listener", gender: "male", thanks: 3 } as const;
  const b = { accountId: "b", role: "venter", gender: "female", thanks: 0 } as const;

  it("keeps only the two account ids and roles of an ended chat", () => {
    const chat = new ChatRegistry().create("venting", a, b);
    const log = new EndedChatLog(WINDOW);
    log.add(chat, 1_000);
    expect(log.get(chat.id)).toEqual({
      chatId: chat.id,
      members: [
        { accountId: "a", role: "listener" },
        { accountId: "b", role: "venter" },
      ],
      endedAt: 1_000,
      thanked: false,
    });
  });

  it("carries over a thank that was given during the chat", () => {
    const chat = new ChatRegistry().create("venting", a, b);
    chat.thanked = true;
    const log = new EndedChatLog(WINDOW);
    log.add(chat, 0);
    expect(log.get(chat.id)?.thanked).toBe(true);
  });

  it("a record expires after the window, not at exactly the window", () => {
    const chat = new ChatRegistry().create("venting", a, b);
    const log = new EndedChatLog(WINDOW);
    log.add(chat, 5_000);
    const record = log.get(chat.id)!;
    expect(log.isExpired(record, 5_000 + WINDOW)).toBe(false);
    expect(log.isExpired(record, 5_000 + WINDOW + 1)).toBe(true);
  });

  it("prune forgets expired records and keeps recent ones", () => {
    const registry = new ChatRegistry();
    const old = registry.create("venting", a, b);
    const recent = registry.create("boredom", { ...a, accountId: "c", role: null }, { ...b, accountId: "d", role: null });
    const log = new EndedChatLog(WINDOW);
    log.add(old, 0);
    log.add(recent, WINDOW);
    log.prune(WINDOW + 1);
    expect(log.get(old.id)).toBeUndefined();
    expect(log.get(recent.id)).toBeDefined();
    expect(log.size).toBe(1);
  });
});
