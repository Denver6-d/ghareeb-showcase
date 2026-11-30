// Developer tool: a second chat user in the terminal, for testing the phone app.
// Follows docs/protocol.md. The account token stays in memory and is never printed.
//
//   npm run partner -- --kind venting --role listener
//   npm run partner -- --url https://ghareeb.example.com
//
// The server address comes from --url, else the PARTNER_URL environment variable, else
// http://127.0.0.1:8080 (the local dev server).
//
// Type a line to send it. Commands: /end /thank /typing /drop /reconnect /join /quit /help

import { createInterface, type Interface } from "node:readline";
import { parseArgs } from "node:util";
import { WebSocket } from "ws";
import { DEFAULT_SERVER_URL, resolveServerAddress, type ServerAddress } from "./partner-url.js";

const KINDS = ["venting", "opinion", "boredom", "advice"] as const;
const GENDERS = ["male", "female", "unspecified"] as const;
const ROLES_BY_KIND: Record<Kind, readonly string[]> = {
  venting: ["listener", "venter"],
  opinion: ["giver", "seeker"],
  advice: ["giver", "seeker"],
  boredom: [],
};
/** The role that complements a phone user who asks for help: they vent or seek, we listen or give. */
const DEFAULT_ROLE: Record<Kind, string | null> = {
  venting: "listener",
  opinion: "giver",
  advice: "giver",
  boredom: null,
};
/** The server accepts one typing signal per 2 seconds, so the tool sends at most this often. */
const TYPING_EVERY_MS = 2100;

type Kind = (typeof KINDS)[number];
type Gender = (typeof GENDERS)[number];

interface Options {
  server: ServerAddress;
  kind: Kind;
  role: string | null;
  gender: Gender;
  sameGenderOnly: boolean;
}

const COMMANDS = `  <text>       send a message (typing is signalled automatically while you type)
  /end         end the chat
  /thank       thank the partner (venter or seeker only; works up to 10 minutes after the chat)
  /typing      send one typing signal by hand
  /drop        close the connection but keep the account (the partner sees partner_away)
  /reconnect   connect again with the same account (resumes the chat within 30 seconds)
  /join        join the queue again with the same options
  /report <reason>
               report the partner with this run's messages of the chat; also blocks and ends it
               reasons: harassment sexual hate spam personal_info minor other
  /block       block the partner (ends the chat; works up to 10 minutes after it)
  /quit        exit`;

const REPORT_REASONS = ["harassment", "sexual", "hate", "spam", "personal_info", "minor", "other"];
/** The server accepts at most this many messages in one report. */
const MAX_REPORT_MESSAGES = 50;

const USAGE = `Usage: npm run partner -- [options]

  --url <url>          server address, http:// or https:// (default: the PARTNER_URL
                       environment variable, else ${DEFAULT_SERVER_URL})
  --kind <kind>        venting | opinion | boredom | advice (default venting)
  --role <role>        venting: listener | venter; opinion/advice: giver | seeker;
                       boredom: none (default: listener, or giver for opinion/advice)
  --gender <gender>    male | female | unspecified (default unspecified)
  --same-gender        only match someone of the same gender (needs --gender)
  --help               show this help

Examples:
  npm run partner
  npm run partner -- --url https://ghareeb.example.com
  npm run partner -- --url https://ghareeb.example.com --kind advice --role seeker

While running:
${COMMANDS}`;

function fail(message: string): never {
  console.error(`error: ${message}\n\n${USAGE}`);
  process.exit(2);
}

function isOneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}

function parseOptions(): Options {
  let parsed;
  try {
    parsed = parseArgs({
      options: {
        url: { type: "string" },
        kind: { type: "string", default: "venting" },
        role: { type: "string" },
        gender: { type: "string", default: "unspecified" },
        "same-gender": { type: "boolean", default: false },
        help: { type: "boolean", default: false },
      },
      strict: true,
      allowPositionals: false,
    });
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }
  const { values } = parsed;
  if (values.help) {
    console.log(USAGE);
    process.exit(0);
  }

  const kind = values.kind;
  if (!isOneOf(KINDS, kind)) fail(`unknown --kind "${kind}"`);
  const gender = values.gender;
  if (!isOneOf(GENDERS, gender)) fail(`unknown --gender "${gender}"`);

  const allowed = ROLES_BY_KIND[kind];
  let role: string | null;
  if (values.role === undefined) {
    role = DEFAULT_ROLE[kind];
  } else if (allowed.length === 0) {
    fail(`boredom has no roles, leave out --role`);
  } else if (!allowed.includes(values.role)) {
    fail(`--role for ${kind} must be ${allowed.join(" or ")}`);
  } else {
    role = values.role;
  }

  const sameGenderOnly = values["same-gender"];
  if (sameGenderOnly && gender === "unspecified") {
    fail("--same-gender needs --gender male or --gender female");
  }

  let server: ServerAddress;
  try {
    server = resolveServerAddress(values.url, process.env["PARTNER_URL"]);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }

  return { server, kind, role, gender, sameGenderOnly };
}

// ---------- output ----------

let rl: Interface | undefined;

/** Prints a line without mangling what the user is typing. */
function show(line: string): void {
  if (rl) {
    process.stdout.write("\r\x1b[2K");
    console.log(line);
    rl.prompt(true);
  } else {
    console.log(line);
  }
}

/** Stops reading the keyboard. After this, show() prints plain lines with no prompt. */
function closeInput(): void {
  const input = rl;
  rl = undefined;
  input?.close();
}

const time = (ms?: number): string =>
  new Date(ms ?? Date.now()).toLocaleTimeString("en-GB", { hour12: false });

// ---------- protocol ----------

async function createAccount(server: ServerAddress): Promise<string> {
  let response: Response;
  try {
    response = await fetch(server.accountsUrl, { method: "POST" });
  } catch {
    throw new Error(`cannot reach ${server.origin} (is the server running?)`);
  }
  if (response.status === 429) {
    const retry = response.headers.get("retry-after");
    throw new Error(`account limit reached (5 per hour per IP)${retry ? `, retry in ${retry}s` : ""}`);
  }
  if (response.status !== 201) throw new Error(`POST /v1/accounts answered HTTP ${response.status}`);
  const body = (await response.json()) as { token?: unknown };
  if (typeof body.token !== "string") throw new Error("POST /v1/accounts returned no token");
  return body.token;
}

type ServerMessage = Record<string, unknown> & { type?: unknown };

function describeChat(message: ServerMessage): string {
  const partner = message["partner"] as { gender?: unknown; thanks?: unknown } | undefined;
  const role = message["yourRole"] === null ? "no role" : `you are ${String(message["yourRole"] ?? "?")}`;
  return (
    `(${String(message["kind"] ?? "?")}, ${role}), partner gender: ${String(partner?.gender ?? "?")}, ` +
    `partner thanks: ${String(partner?.thanks ?? "?")}  chat ${String(message["chatId"] ?? "?")}`
  );
}

function describe(message: ServerMessage): string {
  const str = (key: string): string => String(message[key] ?? "?");
  switch (message.type) {
    case "auth_ok":
      return message["suspended"] === true ? "✓ authenticated (this account is SUSPENDED)" : "✓ authenticated";
    case "presence":
      return message["online"] === null
        ? "◦ online: hidden (below ONLINE_DISPLAY_MIN)"
        : `◦ online: ${str("online")}`;
    case "queued":
      return "… queued, waiting for a partner";
    case "queue_left":
      return "· left the queue";
    case "matched":
      return `★ matched ${describeChat(message)}`;
    case "chat_resumed":
      return `↺ chat resumed ${describeChat(message)}`;
    case "message":
      return `[${time(Number(message["sentAt"]))}] them › ${str("text")}`;
    case "message_ack":
      return `[${time(Number(message["sentAt"]))}]   ✓ delivered`;
    case "partner_typing":
      return "✎ partner is typing…";
    case "partner_away":
      return `⏸ partner away, the chat waits up to ${str("graceSeconds")}s for them`;
    case "partner_back":
      return "▶ partner is back";
    case "thanks_sent":
      return "♥ thanks sent";
    case "you_were_thanked":
      return "♥ you were thanked";
    case "report_received":
      return "⚑ report received (the partner is blocked)";
    case "blocked":
      return "⊘ partner blocked";
    case "help_suggested":
      return `✚ help suggested, level ${str("level")} (the app shows help resources to you only)`;
    case "chat_ended":
      return `■ chat ended: ${str("reason")}`;
    case "error":
      return `✗ error: ${str("code")}`;
    default:
      return `? unknown message type: ${String(message.type)}`;
  }
}

async function main(): Promise<void> {
  const options = parseOptions();
  const { server } = options;
  const wsUrl = server.wsUrl;

  show(`server  ${server.origin}${server.source === "default" ? "" : ` (from ${server.source})`}`);
  show(
    `joining ${options.kind}` +
      (options.role ? ` as ${options.role}` : "") +
      `, gender ${options.gender}` +
      (options.sameGenderOnly ? ", same gender only" : ""),
  );

  if (server.source !== "default") show("creating an account… (a free server that was asleep can take about a minute)");
  // The token lives only in this variable. It is never printed or written anywhere.
  const token = await createAccount(server);
  show("✓ account created");

  let socket: WebSocket | null = null;
  let chatId: string | null = null;
  /** The last chat, so /thank still works after it ended. */
  let lastChatId: string | null = null;
  let joinOnAuth = true;
  let messageCount = 0;
  /** The messages of the current or last chat, as /report sends them: { messageId, text }. */
  let transcript: { messageId: string; text: string }[] = [];
  /** Texts sent but not yet acknowledged, by clientMessageId (the server gives the messageId). */
  const pending = new Map<string, string>();
  let lastTypingAt = 0;
  let quitting = false;

  const send = (message: Record<string, unknown>): boolean => {
    if (socket?.readyState !== WebSocket.OPEN) {
      show("✗ not connected (/reconnect to connect again)");
      return false;
    }
    socket.send(JSON.stringify(message));
    return true;
  };

  const joinQueue = (): void => {
    send({
      type: "join_queue",
      kind: options.kind,
      ...(options.role ? { role: options.role } : {}),
      gender: options.gender,
      sameGenderOnly: options.sameGenderOnly,
    });
  };

  const sendTyping = (): void => {
    if (!chatId || socket?.readyState !== WebSocket.OPEN) return;
    lastTypingAt = Date.now();
    socket.send(JSON.stringify({ type: "typing", chatId }));
  };

  const connect = (): void => {
    const ws = new WebSocket(wsUrl); // No token in the URL: it goes in the first message.
    socket = ws;

    ws.on("open", () => {
      ws.send(JSON.stringify({ type: "auth", token }));
    });

    ws.on("message", (data, isBinary) => {
      if (isBinary) return;
      let message: ServerMessage;
      try {
        message = JSON.parse(data.toString()) as ServerMessage;
      } catch {
        show("? server sent invalid JSON");
        return;
      }
      show(describe(message));
      if (ws !== socket) return; // A connection that has since been replaced.

      switch (message.type) {
        case "auth_ok":
          // Only the first connection joins by itself. After a reconnect the server either
          // resumes the chat (chat_resumed) or you can /join again.
          if (joinOnAuth) joinQueue();
          joinOnAuth = false;
          break;
        case "message":
          if (typeof message["messageId"] === "string" && typeof message["text"] === "string") {
            transcript.push({ messageId: message["messageId"], text: message["text"] });
          }
          break;
        case "message_ack": {
          const clientMessageId = String(message["clientMessageId"]);
          const text = pending.get(clientMessageId);
          pending.delete(clientMessageId);
          if (text !== undefined && typeof message["messageId"] === "string") {
            transcript.push({ messageId: message["messageId"], text });
          }
          break;
        }
        case "error":
          if (typeof message["clientMessageId"] === "string") pending.delete(message["clientMessageId"]);
          break;
        case "matched":
          transcript = [];
          pending.clear();
          chatId = typeof message["chatId"] === "string" ? message["chatId"] : null;
          lastChatId = chatId ?? lastChatId;
          show("  type a message and press Enter · /help lists the commands");
          break;
        case "chat_resumed":
          chatId = typeof message["chatId"] === "string" ? message["chatId"] : null;
          lastChatId = chatId ?? lastChatId;
          break;
        case "chat_ended":
          chatId = null;
          show("  /thank, /report and /block still work for 10 minutes · /join for a new chat · /quit to exit");
          break;
      }
    });

    ws.on("close", (code) => {
      if (quitting) {
        closeInput();
        show("bye");
        process.exit(0);
      }
      if (ws !== socket) {
        show(`· previous connection closed (code ${code})`);
        return;
      }
      socket = null;
      chatId = null;
      show(`■ connection closed (code ${code}) · /reconnect to come back with the same account · /quit to exit`);
    });

    ws.on("error", (err) => {
      show(`✗ connection error: ${err.message}`);
    });
  };

  const quit = (): void => {
    if (quitting) return;
    quitting = true;
    closeInput();
    const ws = socket as WebSocket | null;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close(1000);
    } else {
      show("bye");
      process.exit(0);
    }
  };

  const runCommand = (line: string): void => {
    const [command, ...args] = line.split(/\s+/);
    if (command === "/report") {
      const reason = args[0] ?? "";
      const target = chatId ?? lastChatId;
      if (!REPORT_REASONS.includes(reason)) {
        show(`  usage: /report <reason>   reasons: ${REPORT_REASONS.join(" ")}`);
      } else if (!target) {
        show("  no chat to report yet");
      } else {
        const messages = transcript.slice(-MAX_REPORT_MESSAGES);
        show(`  reporting with ${messages.length} message(s) from this run`);
        send({ type: "report", chatId: target, reason, messages });
      }
      return;
    }
    switch (line) {
      case "/block": {
        const target = chatId ?? lastChatId;
        if (target) send({ type: "block_partner", chatId: target });
        else show("  no chat to block yet");
        return;
      }
      case "/quit":
        return quit();
      case "/help":
        return show(
          `${COMMANDS}\n\n` +
            `  server ${server.origin}\n` +
            "  another server: /quit, then  npm run partner -- --url https://ghareeb.example.com\n" +
            `  (or set PARTNER_URL; with neither, the local server ${DEFAULT_SERVER_URL})`,
        );
      case "/end":
        if (chatId) send({ type: "end_chat", chatId });
        else show("  no active chat");
        return;
      case "/thank": {
        const target = chatId ?? lastChatId;
        if (target) send({ type: "thank_partner", chatId: target });
        else show("  no chat to thank for yet");
        return;
      }
      case "/typing":
        if (chatId) sendTyping();
        else show("  no active chat");
        return;
      case "/drop":
        if (socket) socket.close(1000);
        else show("  not connected");
        return;
      case "/reconnect":
        // If still connected, this opens a second connection and the server replaces the first.
        show("  connecting…");
        return connect();
      case "/join":
        joinQueue();
        return;
      default:
        show(`  unknown command ${line} (/help lists the commands)`);
    }
  };

  connect();

  rl = createInterface({ input: process.stdin, output: process.stdout, prompt: "you › " });
  rl.prompt();
  rl.on("line", (raw) => {
    const line = raw.trim();
    if (line.startsWith("/")) {
      runCommand(line);
    } else if (line !== "") {
      if (chatId) {
        const clientMessageId = `t-${++messageCount}`;
        if (send({ type: "send_message", chatId, clientMessageId, text: line })) pending.set(clientMessageId, line);
      } else {
        show("  not in a chat, message not sent");
      }
    }
    rl?.prompt();
  });
  rl.on("SIGINT", quit);
  rl.on("close", quit);

  // Signal "typing" while a message is being typed (a real terminal only, not piped input).
  if (process.stdin.isTTY) {
    process.stdin.on("keypress", () => {
      const draft = rl?.line ?? "";
      if (draft.trim() === "" || draft.startsWith("/")) return;
      if (Date.now() - lastTypingAt >= TYPING_EVERY_MS) sendTyping();
    });
  }
}

main().catch((err: unknown) => {
  console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
