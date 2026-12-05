import type { AddressInfo } from "node:net";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { createAccount as createStoredAccount, hashToken, InMemoryAccountStore } from "./accounts.js";
import { buildApp, type AppOptions } from "./app.js";
import { REPORT_PURGE_INTERVAL_MS } from "./config.js";
import { InMemoryReportStore } from "./reports.js";
import type { ModerationClient, ModerationResult } from "./safety/moderation.js";

interface Account {
  accountId: string;
  token: string;
}

// Captured before any test installs fake timers, so the test helpers always use real time.
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => realSetTimeout(resolve, ms));

/**
 * Makes the server's clock controllable: its timers and Date only move when the test
 * advances them. Network I/O is not affected.
 */
function useFakeClock(): void {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
}

/** A WebSocket client that lets a test await server messages one by one. */
class TestClient {
  readonly ws: WebSocket;
  readonly closed: Promise<number>;
  /** Every `presence.online` value received, oldest first. */
  readonly presence: (number | null)[] = [];
  /** The type of every message received, in order (presence included). */
  readonly types: string[] = [];
  private presenceRead = 0;
  private readonly inbox: any[] = [];
  private readonly waiters: ((message: any) => void)[] = [];

  constructor(ws: WebSocket) {
    this.ws = ws;
    this.closed = new Promise((resolve) => ws.once("close", (code) => resolve(code)));
    ws.on("message", (data) => {
      const message = JSON.parse(data.toString());
      this.types.push(message.type);
      // Presence arrives on its own schedule, so it is kept apart from the other messages.
      if (message.type === "presence") {
        this.presence.push(message.online);
        return;
      }
      const waiter = this.waiters.shift();
      if (waiter) waiter(message);
      else this.inbox.push(message);
    });
  }

  send(message: unknown): void {
    this.ws.send(JSON.stringify(message));
  }

  /** The next message that is not a presence update. */
  next(timeoutMs = 2000): Promise<any> {
    const queued = this.inbox.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    return new Promise((resolve, reject) => {
      const timer = realSetTimeout(
        () => reject(new Error("timed out waiting for a message")),
        timeoutMs,
      );
      this.waiters.push((message) => {
        realClearTimeout(timer);
        resolve(message);
      });
    });
  }

  /** The next presence value not yet read by the test. */
  async nextPresence(timeoutMs = 2000): Promise<number | null> {
    const deadline = performance.now() + timeoutMs;
    while (this.presence.length <= this.presenceRead) {
      if (performance.now() > deadline) throw new Error("timed out waiting for presence");
      await sleep(5);
    }
    return this.presence[this.presenceRead++] as number | null;
  }

  /** Waits a little (real time) and checks that no non-presence message arrived. */
  async expectQuiet(ms = 80): Promise<void> {
    await sleep(ms);
    expect(this.inbox).toEqual([]);
  }

  /** Closes the socket and waits until the server has seen it. */
  async drop(): Promise<void> {
    this.ws.close();
    await this.closed;
    await sleep(40);
  }
}

let app: FastifyInstance;
let store: InMemoryAccountStore;
let httpUrl: string;
let wsUrl: string;
let clients: TestClient[];

async function start(options: AppOptions = {}): Promise<void> {
  store = new InMemoryAccountStore();
  app = await buildApp({ accounts: store, ...options });
  // Tests listen on loopback only, on a random free port.
  await app.listen({ port: 0, host: "127.0.0.1" });
  const { port } = app.server.address() as AddressInfo;
  httpUrl = `http://127.0.0.1:${port}`;
  wsUrl = `ws://127.0.0.1:${port}/v1/ws`;
}

async function createAccount(): Promise<Account> {
  const response = await fetch(`${httpUrl}/v1/accounts`, { method: "POST" });
  expect(response.status).toBe(201);
  return (await response.json()) as Account;
}

function thanksCountOf(account: Account): number | undefined {
  return store.snapshot().find((a) => a.id === account.accountId)?.thanksCount;
}

async function connect(url = wsUrl): Promise<TestClient> {
  const ws = new WebSocket(url);
  const client = new TestClient(ws);
  clients.push(client);
  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });
  return client;
}

async function connectAs(account: Account): Promise<TestClient> {
  const client = await connect();
  client.send({ type: "auth", token: account.token });
  expect(await client.next()).toEqual({ type: "auth_ok", accountId: expect.any(String) });
  return client;
}

interface Pair {
  a: TestClient;
  b: TestClient;
  chatId: string;
  accountA: Account;
  accountB: Account;
}

/** Matches two already connected clients. Returns the chat id and both matched messages. */
async function match(
  a: TestClient,
  b: TestClient,
  kind = "venting",
  roleA: string | null = "listener",
  roleB: string | null = "venter",
): Promise<{ chatId: string; matchedA: any; matchedB: any }> {
  const join = (role: string | null, gender: string): Record<string, unknown> => ({
    type: "join_queue",
    kind,
    ...(role ? { role } : {}),
    gender,
    sameGenderOnly: false,
  });
  a.send(join(roleA, "male"));
  expect(await a.next()).toEqual({ type: "queued" });
  b.send(join(roleB, "female"));
  const matchedA = await a.next();
  const matchedB = await b.next();
  expect(matchedA.type).toBe("matched");
  expect(matchedB.type).toBe("matched");
  return { chatId: matchedA.chatId, matchedA, matchedB };
}

/** Two authenticated clients in a chat. By default venting: a = listener (male), b = venter (female). */
async function matchedPair(
  kind = "venting",
  roleA: string | null = "listener",
  roleB: string | null = "venter",
): Promise<Pair> {
  const accountA = await createAccount();
  const accountB = await createAccount();
  const a = await connectAs(accountA);
  const b = await connectAs(accountB);
  const { chatId } = await match(a, b, kind, roleA, roleB);
  return { a, b, chatId, accountA, accountB };
}

beforeEach(async () => {
  clients = [];
  await start();
});

afterEach(async () => {
  vi.useRealTimers();
  for (const client of clients) client.ws.terminate();
  await app.close();
});

describe("accounts", () => {
  it("returns an account id and a 32-byte base64url token", async () => {
    const account = await createAccount();
    expect(account.accountId).toMatch(/^[0-9a-f-]{36}$/);
    expect(account.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(account.token, "base64url")).toHaveLength(32);
  });

  it("the store holds only the token hash, never the token", async () => {
    const account = await createAccount();
    const stored = store.snapshot();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.id).toBe(account.accountId);
    expect(stored[0]?.tokenHash).toBe(hashToken(account.token));
    expect(stored[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored[0]?.thanksCount).toBe(0);
    expect(JSON.stringify(stored)).not.toContain(account.token);
  });

  it("limits account creation to 5 per hour per IP", async () => {
    for (let i = 0; i < 5; i++) await createAccount();
    const response = await fetch(`${httpUrl}/v1/accounts`, { method: "POST" });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: "rate_limited" });
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(store.snapshot()).toHaveLength(5);
  });
});

describe("authentication", () => {
  it("rejects a message sent before auth and closes the socket", async () => {
    const client = await connect();
    client.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await client.next()).toEqual({ type: "error", code: "not_authenticated" });
    expect(await client.closed).toBe(4001);
  });

  it("rejects a wrong token and closes the socket", async () => {
    const client = await connect();
    client.send({ type: "auth", token: "not-a-real-token" });
    expect(await client.next()).toEqual({ type: "error", code: "auth_failed" });
    expect(await client.closed).toBe(4001);
  });

  it("ignores a token in the URL", async () => {
    const account = await createAccount();
    const client = await connect(`${wsUrl}?token=${account.token}`);
    client.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await client.next()).toEqual({ type: "error", code: "not_authenticated" });
    expect(await client.closed).toBe(4001);
  });

  it("closes a socket that does not authenticate in time, even with a token in the URL", async () => {
    await app.close();
    await start({ authTimeoutMs: 100 });
    const account = await createAccount();
    const client = await connect(`${wsUrl}?token=${account.token}`);
    expect(await client.next()).toEqual({ type: "error", code: "auth_timeout" });
    expect(await client.closed).toBe(4001);
  });

  it("a new connection for the same account closes the old one", async () => {
    const account = await createAccount();
    const first = await connectAs(account);
    const second = await connectAs(account);
    expect(await first.next()).toEqual({ type: "error", code: "replaced" });
    expect(await first.closed).toBe(4002);
    second.send({ type: "leave_queue" });
    expect(await second.next()).toEqual({ type: "queue_left" });
  });
});

describe("validation", () => {
  it("answers invalid messages with an error and keeps the connection open", async () => {
    const client = await connectAs(await createAccount());
    client.ws.send("this is not json");
    expect(await client.next()).toEqual({ type: "error", code: "invalid_json" });
    client.send({ type: "no_such_type" });
    expect(await client.next()).toEqual({ type: "error", code: "invalid_message" });
    client.send({ type: "join_queue", kind: "venting", role: "listener", gender: "robot", sameGenderOnly: false });
    expect(await client.next()).toEqual({ type: "error", code: "invalid_message" });
    client.send({ type: "typing" });
    expect(await client.next()).toEqual({ type: "error", code: "invalid_message" });
    client.send({ type: "thank_partner", chatId: 7 });
    expect(await client.next()).toEqual({ type: "error", code: "invalid_message" });
    client.send({ type: "leave_queue" });
    expect(await client.next()).toEqual({ type: "queue_left" });
  });

  it("rejects sameGenderOnly with an unspecified gender, and a wrong role", async () => {
    const client = await connectAs(await createAccount());
    client.send({ type: "join_queue", kind: "boredom", gender: "unspecified", sameGenderOnly: true });
    expect(await client.next()).toEqual({ type: "error", code: "gender_required" });
    client.send({ type: "join_queue", kind: "venting", role: "giver", gender: "male", sameGenderOnly: false });
    expect(await client.next()).toEqual({ type: "error", code: "invalid_role" });
  });

  it("allows one queue entry per account", async () => {
    const client = await connectAs(await createAccount());
    const join = { type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false };
    client.send(join);
    expect(await client.next()).toEqual({ type: "queued" });
    client.send(join);
    expect(await client.next()).toEqual({ type: "error", code: "already_in_queue" });
  });
});

describe("chat", () => {
  it("matches two clients, relays a message both ways, and ends the chat", async () => {
    const accountA = await createAccount();
    const accountB = await createAccount();
    const a = await connectAs(accountA);
    const b = await connectAs(accountB);

    a.send({ type: "join_queue", kind: "venting", role: "listener", gender: "male", sameGenderOnly: false });
    expect(await a.next()).toEqual({ type: "queued" });
    b.send({ type: "join_queue", kind: "venting", role: "venter", gender: "female", sameGenderOnly: false });

    const matchedA = await a.next();
    const matchedB = await b.next();
    const chatId: string = matchedA.chatId;
    expect(matchedA).toEqual({
      type: "matched",
      chatId,
      kind: "venting",
      yourRole: "listener",
      partner: { gender: "female", thanks: 0 },
    });
    expect(matchedB).toEqual({
      type: "matched",
      chatId,
      kind: "venting",
      yourRole: "venter",
      partner: { gender: "male", thanks: 0 },
    });
    // The partner's account id is never sent.
    expect(JSON.stringify(matchedA)).not.toContain(accountB.accountId);
    expect(JSON.stringify(matchedB)).not.toContain(accountA.accountId);

    // A -> B
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "  مرحبا  " });
    const toB = await b.next();
    const ackA = await a.next();
    expect(toB).toEqual({ type: "message", chatId, messageId: ackA.messageId, text: "مرحبا", sentAt: ackA.sentAt });
    expect(ackA).toEqual({ type: "message_ack", clientMessageId: "a-1", messageId: toB.messageId, sentAt: toB.sentAt });
    expect(typeof ackA.messageId).toBe("string");
    expect(typeof ackA.sentAt).toBe("number");
    expect(JSON.stringify(toB)).not.toContain(accountA.accountId);

    // B -> A
    b.send({ type: "send_message", chatId, clientMessageId: "b-1", text: "هلا بيك" });
    const toA = await a.next();
    const ackB = await b.next();
    expect(toA).toEqual({ type: "message", chatId, messageId: ackB.messageId, text: "هلا بيك", sentAt: ackB.sentAt });
    expect(ackB.type).toBe("message_ack");
    expect(ackB.clientMessageId).toBe("b-1");

    // End
    a.send({ type: "end_chat", chatId });
    expect(await a.next()).toEqual({ type: "chat_ended", chatId, reason: "you_ended" });
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });

    // The chat is gone for both.
    b.send({ type: "send_message", chatId, clientMessageId: "b-2", text: "بعدك؟" });
    expect(await b.next()).toEqual({ type: "error", code: "not_in_chat", clientMessageId: "b-2" });
  });

  it("a disconnect removes the queue entry", async () => {
    const waiting = await connectAs(await createAccount());
    waiting.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await waiting.next()).toEqual({ type: "queued" });
    waiting.ws.close();
    await waiting.closed;

    const later = await connectAs(await createAccount());
    later.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await later.next()).toEqual({ type: "queued" });
  });

  it("only a member of the chat can send to it or end it", async () => {
    const { a, chatId } = await matchedPair();
    const outsider = await connectAs(await createAccount());
    outsider.send({ type: "send_message", chatId, clientMessageId: "x-1", text: "مرحبا" });
    expect(await outsider.next()).toEqual({ type: "error", code: "not_in_chat", clientMessageId: "x-1" });
    outsider.send({ type: "end_chat", chatId });
    expect(await outsider.next()).toEqual({ type: "error", code: "not_in_chat" });
    // The chat is still alive for its members.
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "مرحبا" });
    expect((await a.next()).type).toBe("message_ack");
  });

  it("cannot join the queue while in a chat", async () => {
    const { a } = await matchedPair();
    a.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await a.next()).toEqual({ type: "error", code: "already_in_chat" });
  });

  it("rejects links and bad lengths without relaying them", async () => {
    const { a, b, chatId } = await matchedPair();
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "شوف example.com" });
    expect(await a.next()).toEqual({ type: "error", code: "links_not_allowed", clientMessageId: "a-1" });
    a.send({ type: "send_message", chatId, clientMessageId: "a-2", text: "   " });
    expect(await a.next()).toEqual({ type: "error", code: "text_empty", clientMessageId: "a-2" });
    a.send({ type: "send_message", chatId, clientMessageId: "a-3", text: "ب".repeat(1001) });
    expect(await a.next()).toEqual({ type: "error", code: "text_too_long", clientMessageId: "a-3" });
    // The only thing B receives is the valid message.
    a.send({ type: "send_message", chatId, clientMessageId: "a-4", text: "تمام" });
    expect((await b.next()).text).toBe("تمام");
  });

  it("rate-limits to 5 messages per 3 seconds per connection", async () => {
    const { a, b, chatId } = await matchedPair();
    for (let i = 1; i <= 6; i++) {
      a.send({ type: "send_message", chatId, clientMessageId: `a-${i}`, text: `رسالة ${i}` });
    }
    for (let i = 1; i <= 5; i++) {
      expect((await a.next()).type).toBe("message_ack");
      expect((await b.next()).type).toBe("message");
    }
    expect(await a.next()).toEqual({ type: "error", code: "rate_limited", clientMessageId: "a-6" });
  });

  it("a message blocked by the filter is not relayed", async () => {
    await app.close();
    await start({
      filter: {
        check: async (text) => (text.includes("ممنوع") ? { allowed: false, code: "message_blocked" } : { allowed: true }),
      },
    });
    const { a, b, chatId } = await matchedPair();
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "هذا ممنوع" });
    expect(await a.next()).toEqual({ type: "error", code: "message_blocked", clientMessageId: "a-1" });
    a.send({ type: "send_message", chatId, clientMessageId: "a-2", text: "هذا عادي" });
    expect((await b.next()).text).toBe("هذا عادي");
  });
});

describe("presence", () => {
  it("sends presence right after auth_ok, with null below the default minimum of 10", async () => {
    const client = await connectAs(await createAccount());
    expect(await client.nextPresence()).toBeNull();
    expect(client.types).toEqual(["auth_ok", "presence"]);
  });

  it("with ONLINE_DISPLAY_MIN 0 the real count is always sent", async () => {
    await app.close();
    await start({ onlineDisplayMin: 0 });
    const a = await connectAs(await createAccount());
    expect(await a.nextPresence()).toBe(1);
    const b = await connectAs(await createAccount());
    expect(await b.nextPresence()).toBe(2);
  });

  it("does not count connections that have not authenticated", async () => {
    await app.close();
    await start({ onlineDisplayMin: 0 });
    await connect();
    await connect();
    const a = await connectAs(await createAccount());
    expect(await a.nextPresence()).toBe(1);
  });

  it("broadcasts at most every 15 seconds, only on change, and null below the threshold", async () => {
    await app.close();
    useFakeClock();
    await start({ onlineDisplayMin: 2 });
    const accountA = await createStoredAccount(store);
    const accountB = await createStoredAccount(store);

    // One online is below the threshold of 2.
    const a = await connectAs(accountA);
    expect(await a.nextPresence()).toBeNull();

    // B gets the fresh count at once. A is not told until the next 15-second tick.
    const b = await connectAs(accountB);
    expect(await b.nextPresence()).toBe(2);
    await sleep(60);
    expect(a.presence).toEqual([null]);

    await vi.advanceTimersByTimeAsync(14_999);
    await sleep(40);
    expect(a.presence).toEqual([null]);

    await vi.advanceTimersByTimeAsync(1);
    expect(await a.nextPresence()).toBe(2);

    // Nothing changed: the next tick sends nothing to anyone.
    await vi.advanceTimersByTimeAsync(15_000);
    await sleep(40);
    expect(a.presence).toEqual([null, 2]);
    expect(b.presence).toEqual([2]);

    // B leaves: at the next tick A drops back below the threshold.
    await b.drop();
    expect(a.presence).toEqual([null, 2]);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await a.nextPresence()).toBeNull();
  });
});

describe("typing indicator", () => {
  it("relays typing to the partner as partner_typing, with no text", async () => {
    const { a, b, chatId } = await matchedPair();
    a.send({ type: "typing", chatId, text: "a secret draft", extra: 1 });
    const received = await b.next();
    expect(received).toEqual({ type: "partner_typing", chatId });
    expect(JSON.stringify(received)).not.toContain("secret");
    await a.expectQuiet();
  });

  it("accepts one typing signal per 2 seconds and silently drops the rest", async () => {
    const { a, b, chatId } = await matchedPair();
    useFakeClock();

    for (let i = 0; i < 4; i++) a.send({ type: "typing", chatId });
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "واحد" });
    // Only the first typing got through, and the sender got no error for the others.
    expect(await b.next()).toEqual({ type: "partner_typing", chatId });
    expect((await b.next()).text).toBe("واحد");
    expect((await a.next()).type).toBe("message_ack");

    // Still inside the 2-second window: dropped.
    await vi.advanceTimersByTimeAsync(1_999);
    a.send({ type: "typing", chatId });
    a.send({ type: "send_message", chatId, clientMessageId: "a-2", text: "اثنان" });
    expect((await b.next()).text).toBe("اثنان");
    expect((await a.next()).type).toBe("message_ack");

    // The window has passed: accepted again.
    await vi.advanceTimersByTimeAsync(1);
    a.send({ type: "typing", chatId });
    expect(await b.next()).toEqual({ type: "partner_typing", chatId });
    await a.expectQuiet();
  });

  it("only a member of the chat may send typing", async () => {
    const { b, chatId } = await matchedPair();
    const outsider = await connectAs(await createAccount());
    outsider.send({ type: "typing", chatId });
    expect(await outsider.next()).toEqual({ type: "error", code: "not_in_chat" });
    await b.expectQuiet();
  });
});

describe("reconnect grace period", () => {
  it("keeps the chat when a member drops and resumes it within 30 seconds", async () => {
    const { a, b, chatId, accountA } = await matchedPair();
    useFakeClock();

    await a.drop();
    expect(await b.next()).toEqual({ type: "partner_away", chatId, graceSeconds: 30 });

    // While the partner is away, messages are rejected (never queued) and typing is dropped.
    b.send({ type: "send_message", chatId, clientMessageId: "b-1", text: "وينك؟" });
    expect(await b.next()).toEqual({ type: "error", code: "partner_away", clientMessageId: "b-1" });
    b.send({ type: "typing", chatId });
    await b.expectQuiet();

    await vi.advanceTimersByTimeAsync(29_000);
    await b.expectQuiet();

    // The same account authenticates again, one second before the deadline.
    const a2 = await connectAs(accountA);
    expect(await a2.next()).toEqual({
      type: "chat_resumed",
      chatId,
      kind: "venting",
      yourRole: "listener",
      partner: { gender: "female", thanks: 0 },
    });
    expect(a2.types).toEqual(["auth_ok", "presence", "chat_resumed"]);
    expect(await b.next()).toEqual({ type: "partner_back", chatId });

    // The original deadline passes: the chat is still alive, and nothing was delivered late.
    await vi.advanceTimersByTimeAsync(5_000);
    await a2.expectQuiet();
    await b.expectQuiet();

    b.send({ type: "send_message", chatId, clientMessageId: "b-2", text: "رجعت؟" });
    expect((await a2.next()).text).toBe("رجعت؟");
    expect((await b.next()).type).toBe("message_ack");
    a2.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "إي رجعت" });
    expect((await b.next()).text).toBe("إي رجعت");
  });

  it("ends the chat with partner_disconnected when the 30 seconds run out", async () => {
    const { a, b, chatId, accountA } = await matchedPair();
    useFakeClock();

    await a.drop();
    expect(await b.next()).toEqual({ type: "partner_away", chatId, graceSeconds: 30 });

    await vi.advanceTimersByTimeAsync(29_999);
    await b.expectQuiet();
    await vi.advanceTimersByTimeAsync(1);
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_disconnected" });

    // B is free to queue again.
    b.send({ type: "join_queue", kind: "boredom", gender: "female", sameGenderOnly: false });
    expect(await b.next()).toEqual({ type: "queued" });

    // A comes back too late: it is told the chat is over, and is not put back into it.
    const a2 = await connectAs(accountA);
    expect(await a2.next()).toEqual({ type: "chat_ended", chatId, reason: "reconnect_timeout" });
    a2.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "مرحبا" });
    expect(await a2.next()).toEqual({ type: "error", code: "not_in_chat", clientMessageId: "a-1" });
  });

  it("ends the chat at once when both members are away", async () => {
    const { a, b, chatId, accountA, accountB } = await matchedPair();
    useFakeClock();

    await a.drop();
    expect(await b.next()).toEqual({ type: "partner_away", chatId, graceSeconds: 30 });
    await b.drop();

    // Both are told at their next connection, even well within the 30 seconds.
    const a2 = await connectAs(accountA);
    expect(await a2.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_disconnected" });
    const b2 = await connectAs(accountB);
    expect(await b2.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_disconnected" });

    // Both can start over, and the old grace timer does nothing when it fires.
    const again = await match(a2, b2);
    await vi.advanceTimersByTimeAsync(31_000);
    await a2.expectQuiet();
    await b2.expectQuiet();
    expect(again.chatId).not.toBe(chatId);
  });

  it("end_chat still works while the partner is away", async () => {
    const { a, b, chatId, accountA } = await matchedPair();
    useFakeClock();

    await a.drop();
    expect(await b.next()).toEqual({ type: "partner_away", chatId, graceSeconds: 30 });
    b.send({ type: "end_chat", chatId });
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "you_ended" });

    // The grace timer was cancelled: nothing more arrives for B.
    await vi.advanceTimersByTimeAsync(31_000);
    await b.expectQuiet();

    const a2 = await connectAs(accountA);
    expect(await a2.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });
  });

  it("a replaced connection keeps its chat: the new connection gets chat_resumed", async () => {
    const { a, b, chatId, accountA } = await matchedPair();

    const a2 = await connectAs(accountA);
    expect(await a.next()).toEqual({ type: "error", code: "replaced" });
    expect(await a.closed).toBe(4002);
    expect(await a2.next()).toEqual({
      type: "chat_resumed",
      chatId,
      kind: "venting",
      yourRole: "listener",
      partner: { gender: "female", thanks: 0 },
    });
    // The handover is instant, so the partner sees neither partner_away nor partner_back.
    await b.expectQuiet();

    b.send({ type: "send_message", chatId, clientMessageId: "b-1", text: "مرحبا" });
    expect((await a2.next()).text).toBe("مرحبا");
  });

  it("a disconnect while waiting in the queue removes the entry, with no grace period", async () => {
    const accountA = await createAccount();
    const a = await connectAs(accountA);
    a.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await a.next()).toEqual({ type: "queued" });
    await a.drop();

    // Reconnecting does not restore the queue entry: a second person just waits.
    const a2 = await connectAs(accountA);
    await a2.expectQuiet();
    const b = await connectAs(await createAccount());
    b.send({ type: "join_queue", kind: "boredom", gender: "female", sameGenderOnly: false });
    expect(await b.next()).toEqual({ type: "queued" });
  });
});

describe("thanks", () => {
  it("the venter can thank the listener once, and the listener cannot thank", async () => {
    const { a, b, chatId, accountA, accountB } = await matchedPair();

    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "thanks_sent", chatId });
    expect(await a.next()).toEqual({ type: "you_were_thanked", chatId });
    expect(thanksCountOf(accountA)).toBe(1);

    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "error", code: "already_thanked" });

    a.send({ type: "thank_partner", chatId });
    expect(await a.next()).toEqual({ type: "error", code: "thanks_not_allowed" });

    expect(thanksCountOf(accountA)).toBe(1);
    expect(thanksCountOf(accountB)).toBe(0);
    await a.expectQuiet();
  });

  it("the seeker can thank the giver in opinion and advice, not the other way round", async () => {
    for (const kind of ["opinion", "advice"]) {
      await app.close();
      await start();
      const { a, b, chatId, accountA, accountB } = await matchedPair(kind, "giver", "seeker");

      a.send({ type: "thank_partner", chatId });
      expect(await a.next()).toEqual({ type: "error", code: "thanks_not_allowed" });
      b.send({ type: "thank_partner", chatId });
      expect(await b.next()).toEqual({ type: "thanks_sent", chatId });
      expect(await a.next()).toEqual({ type: "you_were_thanked", chatId });
      expect(thanksCountOf(accountA)).toBe(1);
      expect(thanksCountOf(accountB)).toBe(0);
    }
  });

  it("is refused in boredom for both members", async () => {
    const { a, b, chatId, accountA, accountB } = await matchedPair("boredom", null, null);
    a.send({ type: "thank_partner", chatId });
    expect(await a.next()).toEqual({ type: "error", code: "thanks_not_allowed" });
    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "error", code: "thanks_not_allowed" });
    expect(thanksCountOf(accountA)).toBe(0);
    expect(thanksCountOf(accountB)).toBe(0);
  });

  it("is allowed up to 10 minutes after the chat ends, still only once", async () => {
    const { a, b, chatId, accountA } = await matchedPair();
    useFakeClock();
    a.send({ type: "end_chat", chatId });
    expect((await a.next()).reason).toBe("you_ended");
    expect((await b.next()).reason).toBe("partner_ended");

    // Exactly 10 minutes later is still inside the window.
    vi.advanceTimersByTime(10 * 60 * 1000);

    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "thanks_sent", chatId });
    expect(await a.next()).toEqual({ type: "you_were_thanked", chatId });
    expect(thanksCountOf(accountA)).toBe(1);

    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "error", code: "already_thanked" });
  });

  it("a thank given during the chat cannot be repeated after it ends", async () => {
    const { a, b, chatId, accountA } = await matchedPair();
    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "thanks_sent", chatId });
    expect(await a.next()).toEqual({ type: "you_were_thanked", chatId });
    b.send({ type: "end_chat", chatId });
    expect((await b.next()).reason).toBe("you_ended");

    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "error", code: "already_thanked" });
    expect(thanksCountOf(accountA)).toBe(1);
  });

  it("is refused with thanks_expired after 10 minutes, and for a chat the server does not know", async () => {
    const { a, b, chatId, accountA } = await matchedPair();
    useFakeClock();
    a.send({ type: "end_chat", chatId });
    expect((await a.next()).reason).toBe("you_ended");
    expect((await b.next()).reason).toBe("partner_ended");

    // One millisecond past 10 minutes is too late.
    vi.advanceTimersByTime(10 * 60 * 1000 + 1);

    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "error", code: "thanks_expired" });
    b.send({ type: "thank_partner", chatId: "no-such-chat" });
    expect(await b.next()).toEqual({ type: "error", code: "thanks_expired" });
    expect(thanksCountOf(accountA)).toBe(0);
    await a.expectQuiet();
  });

  it("someone outside the chat cannot thank", async () => {
    const { a, chatId, accountA, accountB } = await matchedPair();
    const outsider = await connectAs(await createAccount());

    outsider.send({ type: "thank_partner", chatId });
    expect(await outsider.next()).toEqual({ type: "error", code: "not_in_chat" });

    // The same once the chat has ended.
    a.send({ type: "end_chat", chatId });
    expect((await a.next()).reason).toBe("you_ended");
    outsider.send({ type: "thank_partner", chatId });
    expect(await outsider.next()).toEqual({ type: "error", code: "not_in_chat" });

    expect(thanksCountOf(accountA)).toBe(0);
    expect(thanksCountOf(accountB)).toBe(0);
  });

  it("counts a thank for a partner who is offline, and shows the count in the next match", async () => {
    const { a, b, chatId, accountA } = await matchedPair();
    b.send({ type: "end_chat", chatId });
    expect((await b.next()).reason).toBe("you_ended");
    expect((await a.next()).reason).toBe("partner_ended");
    await a.drop();

    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "thanks_sent", chatId });
    expect(thanksCountOf(accountA)).toBe(1);

    // A reconnects (the count is read from the store) and is matched with B again.
    const a2 = await connectAs(accountA);
    await a2.expectQuiet();
    const { matchedA, matchedB } = await match(a2, b);
    expect(matchedB.partner).toEqual({ gender: "male", thanks: 1 });
    expect(matchedA.partner).toEqual({ gender: "female", thanks: 0 });
  });

  it("matched and chat_resumed carry the partner's current thanks count", async () => {
    const { a, b, chatId, accountB } = await matchedPair();
    b.send({ type: "thank_partner", chatId });
    expect(await b.next()).toEqual({ type: "thanks_sent", chatId });
    expect(await a.next()).toEqual({ type: "you_were_thanked", chatId });

    // B reconnects in the same chat: chat_resumed already shows the thank it just gave.
    const b2 = await connectAs(accountB);
    expect(await b2.next()).toEqual({
      type: "chat_resumed",
      chatId,
      kind: "venting",
      yourRole: "venter",
      partner: { gender: "male", thanks: 1 },
    });

    // In a new chat between the same two, the count is in matched.
    b2.send({ type: "end_chat", chatId });
    expect((await b2.next()).reason).toBe("you_ended");
    expect((await a.next()).reason).toBe("partner_ended");
    const { matchedA, matchedB } = await match(a, b2);
    expect(matchedB.partner).toEqual({ gender: "male", thanks: 1 });
    expect(matchedA.partner).toEqual({ gender: "female", thanks: 0 });
  });
});

describe("safety filter", () => {
  /** A moderation service that answers from a function. It never uses the network. */
  class FakeModeration implements ModerationClient {
    readonly seen: string[] = [];
    private readonly answer: (text: string) => Promise<ModerationResult>;

    constructor(answer: (text: string) => Promise<ModerationResult>) {
      this.answer = answer;
    }

    moderate(text: string): Promise<ModerationResult> {
      this.seen.push(text);
      return this.answer(text);
    }
  }

  const clean: ModerationResult = { flagged: {}, scores: {} };

  /** Flags by a marker word in the text, so one fake serves several messages. */
  const byMarker = (): FakeModeration =>
    new FakeModeration(async (text) => {
      if (text.includes("تهديد")) return { flagged: {}, scores: { "harassment/threatening": 0.95 } };
      if (text.includes("خطة")) return { flagged: { "self-harm/intent": true }, scores: {} };
      if (text.includes("حزين")) return { flagged: { "self-harm": true }, scores: {} };
      return clean;
    });

  async function restart(options: AppOptions): Promise<void> {
    await app.close();
    await start(options);
  }

  it("a message with a listed word gets message_blocked and the partner receives nothing", async () => {
    const { a, b, chatId } = await matchedPair();

    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "يا طماطة" });
    expect(await a.next()).toEqual({ type: "error", code: "message_blocked", clientMessageId: "a-1" });
    a.send({ type: "send_message", chatId, clientMessageId: "a-2", text: "p l u m" });
    expect(await a.next()).toEqual({ type: "error", code: "message_blocked", clientMessageId: "a-2" });
    await b.expectQuiet();

    // An ordinary message that only contains a look-alike word goes through.
    a.send({ type: "send_message", chatId, clientMessageId: "a-3", text: "تمشيت بين البساتين اليوم" });
    expect((await b.next()).text).toBe("تمشيت بين البساتين اليوم");
    expect((await a.next()).type).toBe("message_ack");
  });

  it("personal information gets personal_info_not_allowed, short numbers pass", async () => {
    const { a, b, chatId } = await matchedPair();
    // Four messages, to stay under the limit of 5 messages per 3 seconds.
    const refused = ["رقمي 0770 123 4567", "٠٧٧٠١٢٣٤٥٦٧", "+964 770 123 4567", "انستا ahmed_99"];
    for (const [index, text] of refused.entries()) {
      const clientMessageId = `a-${index}`;
      a.send({ type: "send_message", chatId, clientMessageId, text });
      expect(await a.next(), text).toEqual({
        type: "error",
        code: "personal_info_not_allowed",
        clientMessageId,
      });
    }
    await b.expectQuiet();

    a.send({ type: "send_message", chatId, clientMessageId: "a-ok", text: "معدلي 3.5 وسنة 2026 السعر 25000" });
    expect((await b.next()).text).toBe("معدلي 3.5 وسنة 2026 السعر 25000");
  });

  it("an email address is reported as personal information, a plain link as a link", async () => {
    const { a, chatId } = await matchedPair();
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "راسلني ahmed@gmail.com" });
    expect(await a.next()).toEqual({
      type: "error",
      code: "personal_info_not_allowed",
      clientMessageId: "a-1",
    });
    a.send({ type: "send_message", chatId, clientMessageId: "a-2", text: "شوف example.com" });
    expect(await a.next()).toEqual({ type: "error", code: "links_not_allowed", clientMessageId: "a-2" });
  });

  it("a category blocked by the moderation service gets message_blocked", async () => {
    const moderation = byMarker();
    await restart({ moderationClient: moderation });
    const { a, b, chatId } = await matchedPair();

    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "هذا تهديد" });
    expect(await a.next()).toEqual({ type: "error", code: "message_blocked", clientMessageId: "a-1" });
    await b.expectQuiet();

    a.send({ type: "send_message", chatId, clientMessageId: "a-2", text: "هذا عادي" });
    expect((await b.next()).text).toBe("هذا عادي");
    expect((await a.next()).type).toBe("message_ack");
    expect(moderation.seen).toEqual(["هذا تهديد", "هذا عادي"]);
  });

  it("locally refused messages are never sent to the moderation service", async () => {
    const moderation = byMarker();
    await restart({ moderationClient: moderation });
    const { a, chatId } = await matchedPair();

    for (const text of ["يا طماطة", "07701234567", "شوف example.com", "   "]) {
      a.send({ type: "send_message", chatId, clientMessageId: "x", text });
      expect((await a.next()).type).toBe("error");
    }
    expect(moderation.seen).toEqual([]);
  });

  it("a moderation timeout fails open: the message is delivered", async () => {
    const never = new FakeModeration(() => new Promise(() => {}));
    await restart({ moderationClient: never, moderationTimeoutMs: 60 });
    const { a, b, chatId } = await matchedPair();

    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "مرحبا" });
    expect((await b.next()).text).toBe("مرحبا");
    expect(await a.next()).toMatchObject({ type: "message_ack", clientMessageId: "a-1" });

    // The local layers still apply while the service is down.
    a.send({ type: "send_message", chatId, clientMessageId: "a-2", text: "يا طماطة" });
    expect(await a.next()).toEqual({ type: "error", code: "message_blocked", clientMessageId: "a-2" });
    expect(never.seen).toEqual(["مرحبا"]);
  });

  it("a moderation error fails open too", async () => {
    const failing = new FakeModeration(async () => {
      throw new Error("service down");
    });
    await restart({ moderationClient: failing });
    const { a, b, chatId } = await matchedPair();

    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "مرحبا" });
    expect((await b.next()).text).toBe("مرحبا");
    expect((await a.next()).type).toBe("message_ack");
  });

  /** Sends a message from `from` and checks it reached `to` and was acknowledged. */
  async function deliver(from: TestClient, to: TestClient, chatId: string, id: string, text: string) {
    from.send({ type: "send_message", chatId, clientMessageId: id, text });
    expect(await to.next()).toMatchObject({ type: "message", chatId, text });
    expect(await from.next()).toMatchObject({ type: "message_ack", clientMessageId: id });
  }

  it("self-harm: the message is delivered, and help_suggested goes to the sender only, once per level", async () => {
    await restart({ moderationClient: byMarker() });
    const { a, b, chatId } = await matchedPair();

    // B is the venter. The message is delivered like any other. The API says concern.
    await deliver(b, a, chatId, "b-1", "اني حزين كلش");
    expect(await b.next()).toEqual({ type: "help_suggested", chatId, level: "concern" });
    // The partner got the message and nothing else: no hint about the signal.
    await a.expectQuiet();
    expect(a.types.filter((type) => type === "help_suggested")).toEqual([]);

    // A second concern in the same chat: delivered, but no second help_suggested.
    await deliver(b, a, chatId, "b-2", "بعدني حزين");
    await b.expectQuiet();

    // It is per user: the other member gets their own.
    await deliver(a, b, chatId, "a-1", "اني همين حزين");
    expect(await a.next()).toEqual({ type: "help_suggested", chatId, level: "concern" });
    await b.expectQuiet();

    expect(a.types.filter((type) => type === "help_suggested")).toHaveLength(1);
    expect(b.types.filter((type) => type === "help_suggested")).toHaveLength(1);
  });

  it("self-harm: escalation from the API, concern then intent, each once", async () => {
    await restart({ moderationClient: byMarker() });
    const { a, b, chatId } = await matchedPair();

    await deliver(b, a, chatId, "b-1", "اني حزين");
    expect(await b.next()).toEqual({ type: "help_suggested", chatId, level: "concern" });

    await deliver(b, a, chatId, "b-2", "عندي خطة");
    expect(await b.next()).toEqual({ type: "help_suggested", chatId, level: "intent" });

    // Neither level again in this chat.
    await deliver(b, a, chatId, "b-3", "بعدني حزين");
    await deliver(b, a, chatId, "b-4", "نفس الخطة");
    await b.expectQuiet();
    expect(b.types.filter((type) => type === "help_suggested")).toHaveLength(2);
    await a.expectQuiet();
  });

  it("self-harm: escalation from the local lists, without the moderation service", async () => {
    const { a, b, chatId } = await matchedPair();

    await deliver(b, a, chatId, "b-1", "تعبت، عبارة قلق تجريبية");
    expect(await b.next()).toEqual({ type: "help_suggested", chatId, level: "concern" });
    await a.expectQuiet();

    // Another concern phrase: nothing new.
    await deliver(b, a, chatId, "b-2", "وعبارة قلق تجريبية بعد");
    await b.expectQuiet();

    // An explicit intention: help is suggested again, at the higher level.
    await deliver(b, a, chatId, "b-3", "عبارة نية تجريبية");
    expect(await b.next()).toEqual({ type: "help_suggested", chatId, level: "intent" });

    await deliver(b, a, chatId, "b-4", "sample intent phrase");
    await b.expectQuiet();
    await a.expectQuiet();
  });

  it("self-harm: after intent, concern is never sent in that chat", async () => {
    const { a, b, chatId } = await matchedPair();

    await deliver(b, a, chatId, "b-1", "عبارة نية تجريبية");
    expect(await b.next()).toEqual({ type: "help_suggested", chatId, level: "intent" });

    await deliver(b, a, chatId, "b-2", "عبارة قلق تجريبية");
    await deliver(b, a, chatId, "b-3", "sample concern phrase");
    await b.expectQuiet();
    expect(b.types.filter((type) => type === "help_suggested")).toHaveLength(1);
  });

  it("self-harm: a new chat can suggest help again", async () => {
    const { a, b, chatId } = await matchedPair();
    await deliver(b, a, chatId, "b-1", "عبارة قلق تجريبية");
    expect(await b.next()).toEqual({ type: "help_suggested", chatId, level: "concern" });

    b.send({ type: "end_chat", chatId });
    expect((await b.next()).reason).toBe("you_ended");
    expect((await a.next()).reason).toBe("partner_ended");
    const second = await match(a, b);

    await deliver(b, a, second.chatId, "b-2", "عبارة قلق تجريبية");
    expect(await b.next()).toEqual({ type: "help_suggested", chatId: second.chatId, level: "concern" });
  });

  it("self-harm: a blocked message is not delivered, but the sender is still offered help", async () => {
    const { a, b, chatId } = await matchedPair();
    b.send({ type: "send_message", chatId, clientMessageId: "b-1", text: "عبارة قلق تجريبية يا طماطة" });
    const first = await b.next();
    const second = await b.next();
    expect([first, second]).toEqual(
      expect.arrayContaining([
        { type: "help_suggested", chatId, level: "concern" },
        { type: "error", code: "message_blocked", clientMessageId: "b-1" },
      ]),
    );
    await a.expectQuiet();
  });
});

describe("suspect words over the real connection", () => {
  /** Ten messages that must reach the partner: self-talk, quoted speech, Iraqi joking. */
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

  /** Sends all ten, five from each side (the limit is 5 messages per 3 seconds per connection). */
  async function expectAllDelivered(a: TestClient, b: TestClient, chatId: string): Promise<void> {
    for (const [index, text] of mustBeDelivered.entries()) {
      const [sender, receiver] = index < 5 ? [a, b] : [b, a];
      const clientMessageId = `m-${index}`;
      sender.send({ type: "send_message", chatId, clientMessageId, text });
      expect(await receiver.next(), text).toMatchObject({ type: "message", chatId, text });
      expect(await sender.next(), text).toMatchObject({ type: "message_ack", clientMessageId });
    }
  }

  const clean = (): ModerationClient => ({
    moderate: async () => ({ flagged: {}, scores: { harassment: 0.03, hate: 0.01 } }),
  });

  it("delivers them with the moderation layer disabled (no API key)", async () => {
    const { a, b, chatId } = await matchedPair();
    await expectAllDelivered(a, b, chatId);
  });

  it("delivers them when the moderation service does not flag them", async () => {
    await app.close();
    await start({ moderationClient: clean() });
    const { a, b, chatId } = await matchedPair();
    await expectAllDelivered(a, b, chatId);
  });

  it("blocks أنت بصل وكرفس when the service flags harassment, and the partner gets nothing", async () => {
    const seen: string[] = [];
    await app.close();
    await start({
      moderationClient: {
        moderate: async (text) => {
          seen.push(text);
          return text.includes("كرفس")
            ? { flagged: { harassment: true }, scores: { harassment: 0.93 } }
            : { flagged: {}, scores: {} };
        },
      },
    });
    const { a, b, chatId } = await matchedPair();

    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "أنت بصل وكرفس" });
    expect(await a.next()).toEqual({ type: "error", code: "message_blocked", clientMessageId: "a-1" });
    await b.expectQuiet();
    expect(seen).toEqual(["أنت بصل وكرفس"]);
  });

  it("blocks يا طماطة locally with the moderation layer disabled", async () => {
    const { a, b, chatId } = await matchedPair();
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "يا طماطة" });
    expect(await a.next()).toEqual({ type: "error", code: "message_blocked", clientMessageId: "a-1" });
    await b.expectQuiet();
  });
});

describe("report, block and suspension", () => {
  let reports: InMemoryReportStore;

  beforeEach(async () => {
    reports = new InMemoryReportStore();
    await app.close();
    await start({ reports });
  });

  /** A sends one message and B one reply. Returns each as { messageId, text }. */
  async function exchange(a: TestClient, b: TestClient, chatId: string) {
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "شلونك؟ احجيلي" });
    const toB = await b.next();
    expect((await a.next()).type).toBe("message_ack");
    b.send({ type: "send_message", chatId, clientMessageId: "b-1", text: "اني تعبان هواي" });
    const toA = await a.next();
    expect((await b.next()).type).toBe("message_ack");
    return {
      fromA: { messageId: toB.messageId as string, text: toB.text as string },
      fromB: { messageId: toA.messageId as string, text: toA.text as string },
    };
  }

  /** Connects an account straight from the store (no HTTP account limit). */
  async function stored(): Promise<{ account: Account; client: TestClient }> {
    const account = await createStoredAccount(store);
    return { account, client: await connectAs(account) };
  }

  /** Connects and returns the auth_ok message, whatever it carries. */
  async function rawAuth(account: Account): Promise<{ client: TestClient; authOk: any }> {
    const client = await connect();
    client.send({ type: "auth", token: account.token });
    return { client, authOk: await client.next() };
  }

  const isSuspended = (account: Account): boolean | undefined =>
    store.snapshot().find((a) => a.id === account.accountId)?.suspended;

  it("keeps only verified messages: changed, unknown and duplicate ones are dropped", async () => {
    const { a, b, chatId, accountA, accountB } = await matchedPair();
    const { fromA, fromB } = await exchange(a, b, chatId);

    b.send({
      type: "report",
      chatId,
      reason: "harassment",
      messages: [
        fromA,
        { messageId: fromB.messageId, text: "نص تم تغييره" },
        { messageId: "made-up-id", text: "رسالة ما انرسلت" },
        fromA,
      ],
    });
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "you_ended" });
    expect(await b.next()).toEqual({ type: "report_received", chatId });

    const [report] = reports.snapshot();
    expect(reports.snapshot()).toHaveLength(1);
    expect(report?.reportedAccountId).toBe(accountA.accountId);
    expect(report?.reporterAccountId).toBe(accountB.accountId);
    expect(report?.reason).toBe("harassment");
    expect(report?.status).toBe("open");
    expect(report?.messages).toEqual([{ messageId: fromA.messageId, from: "reported", text: fromA.text }]);
    expect(report?.unverifiedCount).toBe(2);
  });

  it("marks which side sent each verified message", async () => {
    const { a, b, chatId } = await matchedPair();
    const { fromA, fromB } = await exchange(a, b, chatId);
    b.send({ type: "report", chatId, reason: "other", messages: [fromA, fromB] });
    expect((await b.next()).type).toBe("chat_ended");
    expect((await b.next()).type).toBe("report_received");
    expect(reports.snapshot()[0]?.messages.map((m) => m.from)).toEqual(["reported", "reporter"]);
  });

  it("a message from another chat does not verify", async () => {
    const first = await matchedPair();
    const { fromA } = await exchange(first.a, first.b, first.chatId);
    first.a.send({ type: "end_chat", chatId: first.chatId });
    expect((await first.a.next()).reason).toBe("you_ended");
    expect((await first.b.next()).reason).toBe("partner_ended");

    const { client: c } = await stored();
    const second = await match(first.b, c);
    first.b.send({ type: "report", chatId: second.chatId, reason: "spam", messages: [fromA] });
    expect((await first.b.next()).type).toBe("chat_ended");
    expect((await first.b.next()).type).toBe("report_received");
    expect(reports.snapshot()[0]?.messages).toEqual([]);
    expect(reports.snapshot()[0]?.unverifiedCount).toBe(1);
  });

  it("reporting ends the chat and blocks: the partner sees only partner_ended", async () => {
    const { a, b, chatId } = await matchedPair();
    b.send({ type: "report", chatId, reason: "sexual", messages: [] });
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "you_ended" });
    expect(await b.next()).toEqual({ type: "report_received", chatId });
    expect(await a.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });
    await a.expectQuiet();
    expect(a.types).not.toContain("report_received");
    expect(a.types).not.toContain("blocked");

    // Blocked: they never meet again.
    a.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await a.next()).toEqual({ type: "queued" });
    b.send({ type: "join_queue", kind: "boredom", gender: "female", sameGenderOnly: false });
    expect(await b.next()).toEqual({ type: "queued" });
  });

  it("only a member can report or block a chat", async () => {
    const { chatId } = await matchedPair();
    const { client: outsider } = await stored();
    outsider.send({ type: "report", chatId, reason: "spam", messages: [] });
    expect(await outsider.next()).toEqual({ type: "error", code: "not_in_chat" });
    outsider.send({ type: "block_partner", chatId });
    expect(await outsider.next()).toEqual({ type: "error", code: "not_in_chat" });
    expect(reports.snapshot()).toEqual([]);
  });

  it("refuses a second report of the same chat by the same account", async () => {
    const { a, b, chatId } = await matchedPair();
    b.send({ type: "report", chatId, reason: "spam", messages: [] });
    expect((await b.next()).type).toBe("chat_ended");
    expect((await b.next()).type).toBe("report_received");
    for (let i = 0; i < 2; i++) {
      b.send({ type: "report", chatId, reason: "harassment", messages: [] });
      expect(await b.next()).toEqual({ type: "error", code: "already_reported" });
    }
    expect(reports.snapshot()).toHaveLength(1);
    // 3 reports from one account do not suspend.
    expect((await a.next()).type).toBe("chat_ended");
    a.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await a.next()).toEqual({ type: "queued" });
  });

  it("refuses a report with too many or too long messages", async () => {
    const { b, chatId } = await matchedPair();
    const many = Array.from({ length: 51 }, (_, i) => ({ messageId: `m-${i}`, text: "نص" }));
    b.send({ type: "report", chatId, reason: "spam", messages: many });
    expect(await b.next()).toEqual({ type: "error", code: "invalid_message" });
    b.send({ type: "report", chatId, reason: "spam", messages: [{ messageId: "m", text: "ب".repeat(1001) }] });
    expect(await b.next()).toEqual({ type: "error", code: "invalid_message" });
    b.send({ type: "report", chatId, reason: "rude", messages: [] });
    expect(await b.next()).toEqual({ type: "error", code: "invalid_message" });

    // 50 messages of 1000 Arabic characters fit in one frame.
    const full = Array.from({ length: 50 }, (_, i) => ({ messageId: `m-${i}`, text: "ب".repeat(1000) }));
    b.send({ type: "report", chatId, reason: "spam", messages: full });
    expect((await b.next()).type).toBe("chat_ended");
    expect(await b.next()).toEqual({ type: "report_received", chatId });
    expect(reports.snapshot()[0]?.unverifiedCount).toBe(50);
  });

  it("works up to 10 minutes after the chat, with the messages still verified", async () => {
    const { a, b, chatId } = await matchedPair();
    const { fromA } = await exchange(a, b, chatId);
    useFakeClock();
    a.send({ type: "end_chat", chatId });
    expect((await a.next()).reason).toBe("you_ended");
    expect((await b.next()).reason).toBe("partner_ended");

    vi.advanceTimersByTime(10 * 60 * 1000);
    b.send({ type: "report", chatId, reason: "harassment", messages: [fromA] });
    // The chat already ended, so only the confirmation comes.
    expect(await b.next()).toEqual({ type: "report_received", chatId });
    expect(reports.snapshot()[0]?.messages).toEqual([{ ...fromA, from: "reported" }]);
  });

  it("refuses a report or a block more than 10 minutes after the chat", async () => {
    const { a, b, chatId } = await matchedPair();
    useFakeClock();
    a.send({ type: "end_chat", chatId });
    expect((await a.next()).reason).toBe("you_ended");
    expect((await b.next()).reason).toBe("partner_ended");

    vi.advanceTimersByTime(10 * 60 * 1000 + 1);
    b.send({ type: "report", chatId, reason: "harassment", messages: [] });
    expect(await b.next()).toEqual({ type: "error", code: "report_expired" });
    b.send({ type: "block_partner", chatId });
    expect(await b.next()).toEqual({ type: "error", code: "block_expired" });
    b.send({ type: "report", chatId: "never-existed", reason: "spam", messages: [] });
    expect(await b.next()).toEqual({ type: "error", code: "report_expired" });
    expect(reports.snapshot()).toEqual([]);
  });

  it("block_partner ends the chat; the partner sees partner_ended, never a block", async () => {
    const { a, b, chatId } = await matchedPair();
    a.send({ type: "block_partner", chatId });
    expect(await a.next()).toEqual({ type: "chat_ended", chatId, reason: "you_ended" });
    expect(await a.next()).toEqual({ type: "blocked", chatId });
    expect(await b.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });
    await b.expectQuiet();
    expect(b.types).not.toContain("blocked");
    expect(reports.snapshot()).toEqual([]);
  });

  it("a blocked pair never matches again, in either order, but both still match others", async () => {
    const { a, b, chatId } = await matchedPair();
    a.send({ type: "block_partner", chatId });
    expect((await a.next()).type).toBe("chat_ended");
    expect((await a.next()).type).toBe("blocked");
    expect((await b.next()).type).toBe("chat_ended");
    const boredom = (gender: string) => ({ type: "join_queue", kind: "boredom", gender, sameGenderOnly: false });

    // The blocked one waits first.
    b.send(boredom("female"));
    expect(await b.next()).toEqual({ type: "queued" });
    a.send(boredom("male"));
    expect(await a.next()).toEqual({ type: "queued" });
    a.send({ type: "leave_queue" });
    expect(await a.next()).toEqual({ type: "queue_left" });
    b.send({ type: "leave_queue" });
    expect(await b.next()).toEqual({ type: "queue_left" });

    // The blocker waits first.
    a.send(boredom("male"));
    expect(await a.next()).toEqual({ type: "queued" });
    b.send(boredom("female"));
    expect(await b.next()).toEqual({ type: "queued" });

    // Someone else is matched with the one who waited longest (A), and B keeps waiting.
    const { client: c } = await stored();
    c.send(boredom("male"));
    expect((await c.next()).type).toBe("matched");
    expect((await a.next()).type).toBe("matched");
    await b.expectQuiet();
  });

  it("a block after the chat ended (within 10 minutes) still prevents a rematch", async () => {
    const { a, b, chatId } = await matchedPair();
    b.send({ type: "end_chat", chatId });
    expect((await b.next()).reason).toBe("you_ended");
    expect((await a.next()).reason).toBe("partner_ended");
    b.send({ type: "block_partner", chatId });
    expect(await b.next()).toEqual({ type: "blocked", chatId });
    await a.expectQuiet();

    a.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await a.next()).toEqual({ type: "queued" });
    b.send({ type: "join_queue", kind: "boredom", gender: "female", sameGenderOnly: false });
    expect(await b.next()).toEqual({ type: "queued" });
  });

  /** `from` sends a message that `to` receives. Returns it as a report would carry it. */
  async function said(from: TestClient, to: TestClient, chatId: string, text: string) {
    from.send({ type: "send_message", chatId, clientMessageId: "e-1", text });
    const received = await to.next();
    expect((await from.next()).type).toBe("message_ack");
    return { messageId: received.messageId as string, text };
  }

  /** X chats with a new reporter, says something, and the reporter reports it. */
  async function reportWithEvidence(xc: TestClient, reason: string): Promise<void> {
    const { client: reporter } = await stored();
    const { chatId } = await match(xc, reporter, "boredom", null, null);
    const evidence = await said(xc, reporter, chatId, "كلام سيء");
    reporter.send({ type: "report", chatId, reason, messages: [evidence] });
    expect((await reporter.next()).reason).toBe("you_ended");
    expect(await reporter.next()).toEqual({ type: "report_received", chatId });
    expect(await xc.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });
  }

  it("3 different evidence-carrying reports within 24 hours suspend an account", async () => {
    const { account: x, client: xc } = await stored();
    for (let i = 1; i <= 3; i++) {
      await reportWithEvidence(xc, "harassment");
      expect(isSuspended(x), `after ${i} reporters`).toBe(i === 3);
    }
    expect(reports.snapshot().every((r) => r.hasEvidence)).toBe(true);

    // Suspended: join_queue is refused, and the next auth says so.
    xc.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await xc.next()).toEqual({ type: "error", code: "account_suspended" });
    const { authOk } = await rawAuth(x);
    expect(authOk).toEqual({ type: "auth_ok", accountId: expect.any(String), suspended: true });
  });

  it("3 reports without evidence do not suspend, but are stored and still block", async () => {
    const { account: x, client: xc } = await stored();
    for (let i = 1; i <= 3; i++) {
      const { client: reporter } = await stored();
      const { chatId } = await match(xc, reporter, "boredom", null, null);
      // Only the reporter's own message, plus an invented one: neither is evidence against X.
      const own = await said(reporter, xc, chatId, "مرحبا");
      reporter.send({
        type: "report",
        chatId,
        reason: "harassment",
        messages: [own, { messageId: "made-up", text: "كلام ما انكال" }],
      });
      expect((await reporter.next()).reason).toBe("you_ended");
      expect(await reporter.next()).toEqual({ type: "report_received", chatId });
      expect(await xc.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });

      // Still blocked: the reporter and X never meet again.
      reporter.send({ type: "join_queue", kind: "boredom", gender: "female", sameGenderOnly: false });
      expect(await reporter.next()).toEqual({ type: "queued" });
      xc.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
      expect(await xc.next()).toEqual({ type: "queued" });
      reporter.send({ type: "leave_queue" });
      expect((await reporter.next()).type).toBe("queue_left");
      xc.send({ type: "leave_queue" });
      expect((await xc.next()).type).toBe("queue_left");
    }
    expect(isSuspended(x)).toBe(false);
    expect(reports.snapshot()).toHaveLength(3);
    expect(reports.snapshot().map((r) => r.hasEvidence)).toEqual([false, false, false]);
  });

  it("two reports with evidence and one without do not suspend", async () => {
    const { account: x, client: xc } = await stored();
    await reportWithEvidence(xc, "harassment");
    await reportWithEvidence(xc, "hate");
    const { client: reporter } = await stored();
    const { chatId } = await match(xc, reporter, "boredom", null, null);
    reporter.send({ type: "report", chatId, reason: "spam", messages: [] });
    expect((await reporter.next()).type).toBe("chat_ended");
    expect((await reporter.next()).type).toBe("report_received");
    expect((await xc.next()).type).toBe("chat_ended");
    expect(isSuspended(x)).toBe(false);
  });

  it("reports older than 24 hours do not count toward suspension", async () => {
    useFakeClock();
    const { account: x, client: xc } = await stored();
    for (let i = 1; i <= 3; i++) {
      await reportWithEvidence(xc, "spam");
      if (i === 1) vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1);
    }
    expect(isSuspended(x)).toBe(false);
  });

  it("minor with a verified message from the reported side suspends at once, and ends the current chat", async () => {
    const { account: x, client: xc } = await stored();
    const { client: reporter } = await stored();
    const first = await match(xc, reporter, "boredom", null, null);
    const evidence = await said(xc, reporter, first.chatId, "عمري 15 سنة");
    reporter.send({ type: "end_chat", chatId: first.chatId });
    expect((await reporter.next()).reason).toBe("you_ended");
    expect((await xc.next()).reason).toBe("partner_ended");

    // X is already chatting with someone else when the report arrives.
    const { client: other } = await stored();
    const second = await match(xc, other, "boredom", null, null);
    reporter.send({ type: "report", chatId: first.chatId, reason: "minor", messages: [evidence] });
    expect(await reporter.next()).toEqual({ type: "report_received", chatId: first.chatId });

    expect(await xc.next()).toEqual({ type: "chat_ended", chatId: second.chatId, reason: "account_suspended" });
    expect(await other.next()).toEqual({ type: "chat_ended", chatId: second.chatId, reason: "partner_ended" });
    await other.expectQuiet();
    expect(isSuspended(x)).toBe(true);
    expect(reports.snapshot()[0]).toMatchObject({ reason: "minor", hasEvidence: true, priority: false });

    xc.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await xc.next()).toEqual({ type: "error", code: "account_suspended" });
  });

  it("minor with no verified messages does not suspend and is stored as priority", async () => {
    const { account: x, client: xc } = await stored();
    const { client: reporter } = await stored();
    const { chatId } = await match(xc, reporter, "boredom", null, null);
    reporter.send({ type: "report", chatId, reason: "minor", messages: [{ messageId: "made-up", text: "x" }] });
    expect((await reporter.next()).reason).toBe("you_ended");
    expect(await reporter.next()).toEqual({ type: "report_received", chatId });
    expect(await xc.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });

    expect(isSuspended(x)).toBe(false);
    expect(reports.snapshot()[0]).toMatchObject({ reason: "minor", hasEvidence: false, priority: true });
    xc.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await xc.next()).toEqual({ type: "queued" });
  });

  it("minor whose only verified messages are from the reporter does not suspend", async () => {
    const { account: x, client: xc } = await stored();
    const { client: reporter } = await stored();
    const { chatId } = await match(xc, reporter, "boredom", null, null);
    const own = await said(reporter, xc, chatId, "انت شكد عمرك؟");
    reporter.send({ type: "report", chatId, reason: "minor", messages: [own] });
    expect((await reporter.next()).reason).toBe("you_ended");
    expect(await reporter.next()).toEqual({ type: "report_received", chatId });
    expect(await xc.next()).toEqual({ type: "chat_ended", chatId, reason: "partner_ended" });

    expect(isSuspended(x)).toBe(false);
    expect(reports.snapshot()[0]).toMatchObject({
      reason: "minor",
      hasEvidence: false,
      priority: true,
      messages: [{ from: "reporter", text: "انت شكد عمرك؟" }],
    });
  });

  it("a suspended account waiting in the queue is removed and told", async () => {
    const { account: x, client: xc } = await stored();
    const { client: reporter } = await stored();
    const { chatId } = await match(xc, reporter, "boredom", null, null);
    const evidence = await said(xc, reporter, chatId, "عمري 14");
    reporter.send({ type: "end_chat", chatId });
    expect((await reporter.next()).type).toBe("chat_ended");
    expect((await xc.next()).type).toBe("chat_ended");

    xc.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await xc.next()).toEqual({ type: "queued" });
    reporter.send({ type: "report", chatId, reason: "minor", messages: [evidence] });
    expect((await reporter.next()).type).toBe("report_received");
    expect(await xc.next()).toEqual({ type: "error", code: "account_suspended" });
    expect(isSuspended(x)).toBe(true);

    // Nobody can be matched with the removed entry.
    const { client: someone } = await stored();
    someone.send({ type: "join_queue", kind: "boredom", gender: "female", sameGenderOnly: false });
    expect(await someone.next()).toEqual({ type: "queued" });
  });

  it("limits reports to 10 per account per 24 hours", async () => {
    const { client: reporter } = await stored();
    for (let i = 1; i <= 10; i++) {
      const { client: partner } = await stored();
      const { chatId } = await match(reporter, partner, "boredom", null, null);
      reporter.send({ type: "report", chatId, reason: "spam", messages: [] });
      expect((await reporter.next()).type).toBe("chat_ended");
      expect(await reporter.next()).toEqual({ type: "report_received", chatId });
    }
    const { client: eleventh } = await stored();
    const { chatId } = await match(reporter, eleventh, "boredom", null, null);
    reporter.send({ type: "report", chatId, reason: "spam", messages: [] });
    expect(await reporter.next()).toEqual({ type: "error", code: "rate_limited" });
    // A refused report neither ends the chat nor blocks.
    await eleventh.expectQuiet();
    expect(reports.snapshot()).toHaveLength(10);
  });

  it("deletes reported text after the retention period", async () => {
    await app.close();
    useFakeClock();
    reports = new InMemoryReportStore();
    await start({ reports, reportRetentionDays: 1 });
    const { a, b, chatId } = await matchedPair();
    const { fromA } = await exchange(a, b, chatId);
    b.send({ type: "report", chatId, reason: "harassment", messages: [fromA] });
    expect((await b.next()).type).toBe("chat_ended");
    expect((await b.next()).type).toBe("report_received");
    expect(reports.snapshot()[0]?.messages).toHaveLength(1);

    // The hourly job runs, and keeps text that is younger than the retention period.
    await vi.advanceTimersByTimeAsync(REPORT_PURGE_INTERVAL_MS);
    expect(reports.snapshot()[0]?.messages).toHaveLength(1);

    // One day later. The clock is moved, not run: running 24 hours of timers would also run
    // the heartbeat and the presence broadcast about 8,600 times against the two open sockets,
    // which is seconds of real work and has nothing to do with what is tested here.
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
    await vi.advanceTimersByTimeAsync(REPORT_PURGE_INTERVAL_MS);
    const [report] = reports.snapshot();
    expect(report?.messages).toEqual([]);
    expect(report?.textDeletedAt).not.toBeNull();
    expect(report?.reason).toBe("harassment");
  });
});

describe("admin routes", () => {
  const TOKEN = "admin-test-token-0123456789abcdef";
  let reports: InMemoryReportStore;

  const call = (method: string, path: string, token?: string, body?: unknown) =>
    fetch(`${httpUrl}${path}`, {
      method,
      headers: {
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  async function withAdmin(): Promise<void> {
    reports = new InMemoryReportStore();
    await app.close();
    await start({ reports, adminToken: TOKEN });
  }

  it("do not exist without ADMIN_TOKEN (404)", async () => {
    expect((await call("GET", "/admin/reports?status=open", TOKEN)).status).toBe(404);
    expect((await call("POST", "/admin/reports/x/resolve", TOKEN, { action: "dismiss" })).status).toBe(404);
    expect((await call("POST", "/admin/accounts/x/unsuspend", TOKEN)).status).toBe(404);
  });

  it("answer 401 without a token or with a wrong one", async () => {
    await withAdmin();
    expect((await call("GET", "/admin/reports")).status).toBe(401);
    expect((await call("GET", "/admin/reports", "wrong-token")).status).toBe(401);
    expect((await call("GET", "/admin/reports", `${TOKEN}x`)).status).toBe(401);
    const lowercase = await fetch(`${httpUrl}/admin/reports`, { headers: { authorization: TOKEN } });
    expect(lowercase.status).toBe(401);
    expect(await (await call("POST", "/admin/accounts/x/unsuspend", "nope")).json()).toEqual({ error: "unauthorized" });
  });

  it("list, resolve and unsuspend, without ever exposing the reporter", async () => {
    await withAdmin();
    const { a, b, chatId, accountA, accountB } = await matchedPair();
    a.send({ type: "send_message", chatId, clientMessageId: "a-1", text: "كلام مسيء" });
    const toB = await b.next();
    expect((await a.next()).type).toBe("message_ack");
    b.send({ type: "report", chatId, reason: "harassment", messages: [{ messageId: toB.messageId, text: toB.text }] });
    expect((await b.next()).type).toBe("chat_ended");
    expect((await b.next()).type).toBe("report_received");
    expect((await a.next()).type).toBe("chat_ended");

    const listResponse = await call("GET", "/admin/reports?status=open", TOKEN);
    expect(listResponse.status).toBe(200);
    const raw = await listResponse.text();
    expect(raw).not.toContain(accountB.accountId);
    expect(raw).not.toContain(chatId);
    expect(raw).not.toContain("reporter\"");
    const { reports: open } = JSON.parse(raw);
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({
      reportedAccountId: accountA.accountId,
      reportedAccountSuspended: false,
      reason: "harassment",
      status: "open",
      messages: [{ from: "reported", text: "كلام مسيء" }],
      unverifiedCount: 0,
      textDeletedAt: null,
    });
    expect(Object.keys(open[0]).sort()).toEqual(
      ["createdAt", "hasEvidence", "id", "messages", "priority", "reason", "reportedAccountId", "reportedAccountSuspended", "status", "textDeletedAt", "unverifiedCount"].sort(),
    );
    expect((await call("GET", "/admin/reports?status=bogus", TOKEN)).status).toBe(400);

    // Suspend through the report: the account is suspended live.
    const resolved = await call("POST", `/admin/reports/${open[0].id}/resolve`, TOKEN, { action: "suspend" });
    expect(resolved.status).toBe(200);
    const resolvedRaw = await resolved.text();
    expect(resolvedRaw).not.toContain(accountB.accountId);
    expect(JSON.parse(resolvedRaw).report).toMatchObject({ status: "actioned", reportedAccountSuspended: true });
    a.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await a.next()).toEqual({ type: "error", code: "account_suspended" });

    expect((await call("POST", `/admin/reports/${open[0].id}/resolve`, TOKEN, { action: "dismiss" })).status).toBe(409);
    expect((await call("POST", "/admin/reports/nope/resolve", TOKEN, { action: "dismiss" })).status).toBe(404);
    expect((await call("POST", `/admin/reports/${open[0].id}/resolve`, TOKEN, { action: "ban" })).status).toBe(400);
    expect(await (await call("GET", "/admin/reports?status=open", TOKEN)).json()).toEqual({ reports: [] });
    const actioned = (await (await call("GET", "/admin/reports?status=actioned", TOKEN)).json()) as { reports: unknown[] };
    expect(actioned.reports).toHaveLength(1);

    // Unsuspend: the account can queue again at once.
    const unsuspended = await call("POST", `/admin/accounts/${accountA.accountId}/unsuspend`, TOKEN);
    expect(await unsuspended.json()).toEqual({ accountId: accountA.accountId, suspended: false });
    a.send({ type: "join_queue", kind: "boredom", gender: "male", sameGenderOnly: false });
    expect(await a.next()).toEqual({ type: "queued" });
    expect((await call("POST", "/admin/accounts/nobody/unsuspend", TOKEN)).status).toBe(404);
  });

  it("lists a minor report without evidence first, marked priority", async () => {
    await withAdmin();
    const x = await createStoredAccount(store);
    const xc = await connectAs(x);

    // An older "minor" report with no evidence…
    const first = await connectAs(await createStoredAccount(store));
    const chat1 = await match(xc, first, "boredom", null, null);
    first.send({ type: "report", chatId: chat1.chatId, reason: "minor", messages: [] });
    expect((await first.next()).type).toBe("chat_ended");
    expect((await first.next()).type).toBe("report_received");
    expect((await xc.next()).type).toBe("chat_ended");

    // …and a newer report with evidence.
    const second = await connectAs(await createStoredAccount(store));
    const chat2 = await match(xc, second, "boredom", null, null);
    xc.send({ type: "send_message", chatId: chat2.chatId, clientMessageId: "x-1", text: "كلام سيء" });
    const evidence = await second.next();
    expect((await xc.next()).type).toBe("message_ack");
    second.send({
      type: "report",
      chatId: chat2.chatId,
      reason: "harassment",
      messages: [{ messageId: evidence.messageId, text: evidence.text }],
    });
    expect((await second.next()).type).toBe("chat_ended");
    expect((await second.next()).type).toBe("report_received");
    expect((await xc.next()).type).toBe("chat_ended");

    const { reports: open } = (await (await call("GET", "/admin/reports?status=open", TOKEN)).json()) as {
      reports: { reason: string; priority: boolean; hasEvidence: boolean; reportedAccountSuspended: boolean }[];
    };
    expect(open.map((r) => [r.reason, r.priority, r.hasEvidence])).toEqual([
      ["minor", true, false],
      ["harassment", false, true],
    ]);
    expect(open[0]?.reportedAccountSuspended).toBe(false);
  });

  it("dismiss closes a report without suspending", async () => {
    await withAdmin();
    const { a, b, chatId, accountA } = await matchedPair();
    b.send({ type: "report", chatId, reason: "other", messages: [] });
    expect((await b.next()).type).toBe("chat_ended");
    expect((await b.next()).type).toBe("report_received");
    expect((await a.next()).type).toBe("chat_ended");
    const [report] = reports.snapshot();

    const response = await call("POST", `/admin/reports/${report?.id}/resolve`, TOKEN, { action: "dismiss" });
    expect(((await response.json()) as { report: unknown }).report).toMatchObject({ status: "dismissed", reportedAccountSuspended: false });
    expect(store.snapshot().find((x) => x.id === accountA.accountId)?.suspended).toBe(false);
  });
});
