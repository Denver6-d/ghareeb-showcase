// The admin CLI (npm run admin), without its process wiring: scripts/admin.ts runs it with the
// real terminal, environment and fetch, and admin-cli.test.ts with fakes.
//
// The token is a password for the admin routes of a live server, so:
//   - it is never accepted on the command line (it would stay in the shell's history);
//   - it comes from the ADMIN_TOKEN environment variable, else (for a server on this computer
//     only) from server/.env, else from a prompt that does not echo what is typed;
//   - it is never printed, not even in an error message, and it goes only in the Authorization
//     header, never in a URL;
//   - it is sent only over https://, except to a server on this computer.

import { parseArgs } from "node:util";
import { MIN_ADMIN_TOKEN_LENGTH } from "../src/config.js";
import { DEFAULT_SERVER_URL } from "./partner-url.js";

export { DEFAULT_SERVER_URL };

export const USAGE = `Usage: npm run admin -- <command> [--url <address>]

  reports [open|dismissed|actioned|all]   list reports (default: open)
  dismiss <reportId>                      close a report without action
  suspend <reportId>                      suspend the reported account and close the report
  unsuspend <accountId>                   lift a suspension
  delete-account <accountId>              delete an account for good, at its owner's request

Server: --url, else the ADMIN_URL environment variable, else ${DEFAULT_SERVER_URL}.
        Any server not on this computer needs https://.
Token:  the ADMIN_TOKEN environment variable; for a server on this computer, else server/.env;
        otherwise the tool asks for it (typing is hidden). It is never a command-line option.`;

/** How long one request may take. A sleeping free Render service needs about a minute to wake. */
export const REQUEST_TIMEOUT_MS = 90_000;

/** An error meant for the user. Its message never contains the token. */
export class AdminCliError extends Error {
  constructor(
    message: string,
    /** 2: wrong use of the tool (also prints the usage). 1: the request failed. 130: cancelled. */
    readonly exitCode: 1 | 2 | 130 = 2,
  ) {
    super(message);
  }
}

// ---------- the server ----------

export interface AdminTarget {
  /** Scheme, host and port only. */
  origin: string;
  source: "--url" | "ADMIN_URL" | "default";
  /** The server runs on this computer (loopback address). */
  local: boolean;
}

function isLoopback(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "[::1]" || /^127(?:\.\d{1,3}){3}$/.test(host);
}

/**
 * Picks the server: the --url flag wins, then ADMIN_URL (an empty one counts as unset), then
 * DEFAULT_SERVER_URL, the local dev server, as before. Any path, query or fragment is dropped.
 * Plain http:// is accepted only for this computer: anywhere else the token would cross the
 * network unencrypted. The address is not repeated in errors, in case a token was pasted there.
 */
export function resolveAdminTarget(flag: string | undefined, env: string | undefined): AdminTarget {
  let raw: string;
  let source: AdminTarget["source"];
  if (flag !== undefined) {
    raw = flag.trim();
    source = "--url";
    if (raw === "") throw new AdminCliError("--url is empty");
  } else if (env !== undefined && env.trim() !== "") {
    raw = env.trim();
    source = "ADMIN_URL";
  } else {
    raw = DEFAULT_SERVER_URL;
    source = "default";
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AdminCliError(`${source} is not a valid address (expected e.g. https://ghareeb.example.com)`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AdminCliError(`${source} must start with https:// (or http:// for a server on this computer)`);
  }
  if (url.username !== "" || url.password !== "") {
    throw new AdminCliError(`${source} must not contain a user name or password`);
  }
  const local = isLoopback(url.hostname);
  if (url.protocol === "http:" && !local) {
    throw new AdminCliError(
      `${source} uses http:// for a server that is not on this computer: the token would travel unencrypted. Use https://`,
    );
  }
  return { origin: url.origin, source, local };
}

// ---------- the token ----------

export type TokenSource = "ADMIN_TOKEN" | "server/.env" | "prompt";

/**
 * Trims the token and refuses one that cannot be right, before anything is sent: shorter than
 * the server accepts, or with characters that cannot go in an HTTP header (fetch would put the
 * whole header, token included, in its error message).
 */
export function checkToken(raw: string, source: TokenSource): string {
  const token = raw.trim();
  const from = source === "prompt" ? "the token you entered" : `the token from ${source}`;
  if (token === "") throw new AdminCliError(`${from} is empty`);
  if (token.length < MIN_ADMIN_TOKEN_LENGTH) {
    throw new AdminCliError(
      `${from} is shorter than ${MIN_ADMIN_TOKEN_LENGTH} characters, so the server cannot have it`,
    );
  }
  if (!/^[\x21-\x7e]+$/.test(token)) {
    throw new AdminCliError(`${from} contains spaces or characters other than plain ASCII`);
  }
  return token;
}

export interface TokenSources {
  env: string | undefined;
  /** ADMIN_TOKEN from server/.env, or undefined. Only called for a server on this computer. */
  readDotEnv: () => string | undefined;
  /** Asks for the token without echoing it. */
  prompt: () => Promise<string>;
}

/**
 * The token, in this order: ADMIN_TOKEN (an empty one counts as unset); for a server on this
 * computer only, ADMIN_TOKEN in server/.env (the dev server's own token, as before); otherwise
 * the hidden prompt. server/.env is never read for a remote server: its token is the local one.
 */
export async function resolveToken(
  target: AdminTarget,
  sources: TokenSources,
): Promise<{ token: string; source: TokenSource }> {
  if (sources.env !== undefined && sources.env.trim() !== "") {
    return { token: checkToken(sources.env, "ADMIN_TOKEN"), source: "ADMIN_TOKEN" };
  }
  if (target.local) {
    const fromFile = sources.readDotEnv();
    if (fromFile !== undefined && fromFile.trim() !== "") {
      return { token: checkToken(fromFile, "server/.env"), source: "server/.env" };
    }
  }
  return { token: checkToken(await sources.prompt(), "prompt"), source: "prompt" };
}

// ---------- hidden input ----------

/** The parts of process.stdin the prompt uses. */
export interface HiddenInput {
  readonly isTTY?: boolean;
  setRawMode?(mode: boolean): unknown;
  setEncoding(encoding: "utf8"): unknown;
  on(event: "data", listener: (chunk: string | Buffer) => void): unknown;
  removeListener(event: "data", listener: (chunk: string | Buffer) => void): unknown;
  resume(): unknown;
  pause(): unknown;
}

export interface TextOutput {
  write(text: string): unknown;
}

/**
 * Reads one line from the terminal with echo off: nothing is written for the characters typed
 * or pasted, only the prompt and, at the end, a line break. Backspace and Ctrl+U edit, Enter
 * finishes, Ctrl+C (or Ctrl+D on an empty line) cancels. Arrow keys and other escape sequences
 * are ignored. Refuses to run without a terminal: input from a pipe would not be hidden anyway.
 */
export function readHidden(prompt: string, input: HiddenInput, output: TextOutput): Promise<string> {
  const setRawMode = input.setRawMode?.bind(input);
  if (input.isTTY !== true || setRawMode === undefined) {
    return Promise.reject(
      new AdminCliError("ADMIN_TOKEN is not set and there is no terminal to ask for it in", 1),
    );
  }
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (error?: AdminCliError): void => {
      input.removeListener("data", onData);
      setRawMode(false);
      input.pause();
      output.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string | Buffer): void => {
      // Escape sequences: arrow keys, function keys, bracketed-paste markers.
      const text = String(chunk).replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1bO[\s\S]|\x1b/g, "");
      for (const ch of text) {
        if (ch === "\r" || ch === "\n") return finish();
        if (ch === "\u0003" || (ch === "\u0004" && value === "")) {
          return finish(new AdminCliError("cancelled", 130));
        }
        if (ch === "\u007f" || ch === "\b") value = Array.from(value).slice(0, -1).join("");
        else if (ch === "\u0015") value = "";
        else if (ch >= " ") value += ch;
      }
      return undefined;
    };
    output.write(prompt);
    input.setEncoding("utf8");
    setRawMode(true);
    input.on("data", onData);
    input.resume();
  });
}

// ---------- the commands ----------

interface AdminReport {
  id: string;
  priority: boolean;
  hasEvidence: boolean;
  /** null: the reported account was deleted by its owner. */
  reportedAccountId: string | null;
  reportedAccountSuspended: boolean;
  reason: string;
  status: string;
  createdAt: string;
  messages: { from: "reported" | "reporter"; text: string }[];
  unverifiedCount: number;
  textDeletedAt: string | null;
}

const STATUSES = ["open", "dismissed", "actioned", "all"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AdminIo {
  /** The arguments after `npm run admin --`. */
  argv: readonly string[];
  env: { readonly ADMIN_URL?: string | undefined; readonly ADMIN_TOKEN?: string | undefined };
  fetch: typeof fetch;
  readDotEnv: () => string | undefined;
  prompt: () => Promise<string>;
  out: (line: string) => void;
  err: (line: string) => void;
}

/** Refuses anything that looks like a token option, without repeating what was typed. */
function refuseTokenOption(argv: readonly string[]): void {
  for (const arg of argv) {
    if (arg === "--") return;
    if (/^-{1,2}(?:admin[-_]?)?token(?:=|$)/i.test(arg)) {
      throw new AdminCliError(
        "there is no token option: a token on the command line stays in your shell history. " +
          "Set ADMIN_TOKEN or let the tool ask for it",
      );
    }
  }
}

function requireId(value: string | undefined, what: "report" | "account", command: string): string {
  if (value === undefined) throw new AdminCliError(`${command} needs ${what === "report" ? "a report" : "an account"} id`);
  // Not repeated: if something else was pasted here by mistake, it stays off the screen.
  if (!UUID.test(value)) throw new AdminCliError(`that is not ${what === "report" ? "a report" : "an account"} id (a UUID)`);
  return value.toLowerCase();
}

async function call(
  io: AdminIo,
  target: AdminTarget,
  token: string,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<unknown> {
  let response: Response;
  try {
    response = await io.fetch(`${target.origin}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      // A redirect is never followed: the token goes only to the address that was given.
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new AdminCliError(`${target.origin} did not answer within ${REQUEST_TIMEOUT_MS / 1000} s`, 1);
    }
    // The error itself is not printed: some fetch errors repeat the request headers.
    throw new AdminCliError(
      `cannot reach ${target.origin} (${target.local ? "is the server running?" : "check the address; a sleeping server can take about a minute"})`,
      1,
    );
  }
  if (response.status >= 300 && response.status < 400) {
    throw new AdminCliError(
      `${target.origin} answered with a redirect (HTTP ${response.status}). It was not followed: give the server's own https:// address`,
      1,
    );
  }
  const data = (await response.json().catch(() => ({}))) as { error?: unknown };
  const code = typeof data.error === "string" && /^[a-z_]{1,40}$/.test(data.error) ? data.error : undefined;
  if (response.status === 404 && code === "not_found") {
    throw new AdminCliError(
      target.local
        ? "the admin routes are off: set ADMIN_TOKEN in server/.env and restart the server"
        : "the admin routes are off on that server: ADMIN_TOKEN is not set in its environment (Render: Environment)",
      1,
    );
  }
  if (response.status === 401) throw new AdminCliError("the server refused the token (HTTP 401)", 1);
  if (response.status === 429) {
    const seconds = Number(response.headers.get("retry-after"));
    const wait = Number.isFinite(seconds) && seconds > 0 ? `about ${Math.ceil(seconds / 60)} minute(s)` : "a while";
    throw new AdminCliError(
      `too many wrong tokens were sent from this address: the server refuses every admin request from it for ${wait} (HTTP 429)`,
      1,
    );
  }
  if (response.status === 409 && code === "account_deleted") {
    throw new AdminCliError("that account was deleted by its owner: the report can only be dismissed", 1);
  }
  if (!response.ok) throw new AdminCliError(`HTTP ${response.status}: ${code ?? "unknown error"}`, 1);
  return data;
}

function printReport(io: AdminIo, report: AdminReport): void {
  const suspended = report.reportedAccountSuspended ? "  [SUSPENDED]" : "";
  const flags = [report.priority ? "PRIORITY" : "", report.hasEvidence ? "" : "no evidence"].filter(Boolean);
  const flagText = flags.length > 0 ? `  [${flags.join(", ")}]` : "";
  io.out(`\n■ ${report.id}  ${report.status.toUpperCase()}  ${report.reason}  ${report.createdAt}${flagText}`);
  io.out(
    report.reportedAccountId === null
      ? "  reported account: deleted by its owner (the report is kept until its text expires, then deleted)"
      : `  reported account: ${report.reportedAccountId}${suspended}`,
  );
  if (report.textDeletedAt) {
    io.out(`  text deleted on ${report.textDeletedAt} (retention period)`);
  } else if (report.messages.length === 0) {
    io.out("  no verified messages");
  }
  for (const message of report.messages) {
    io.out(`  ${message.from === "reported" ? "REPORTED ›" : "reporter ›"} ${message.text}`);
  }
  if (report.unverifiedCount > 0) io.out(`  (${report.unverifiedCount} message(s) failed verification and were dropped)`);
}

async function run(io: AdminIo): Promise<void> {
  refuseTokenOption(io.argv);
  let parsed;
  try {
    parsed = parseArgs({
      args: [...io.argv],
      options: { url: { type: "string" }, help: { type: "boolean" } },
      allowPositionals: true,
    });
  } catch (err) {
    throw new AdminCliError(err instanceof Error ? err.message : "invalid options");
  }
  const { values, positionals } = parsed;
  if (values.help === true || positionals.length === 0) {
    io.out(USAGE);
    return;
  }

  // Everything that can be checked without the server is checked before the token is asked for.
  const [command, argument, extra] = positionals;
  if (extra !== undefined) throw new AdminCliError("too many arguments");
  let request: { method: "GET" | "POST"; path: string; body?: unknown };
  switch (command) {
    case "reports": {
      const status = argument ?? "open";
      if (!(STATUSES as readonly string[]).includes(status)) {
        throw new AdminCliError(`unknown status: use one of ${STATUSES.join(", ")}`);
      }
      request = { method: "GET", path: `/admin/reports${status === "all" ? "" : `?status=${status}`}` };
      break;
    }
    case "dismiss":
    case "suspend":
      request = {
        method: "POST",
        path: `/admin/reports/${requireId(argument, "report", command)}/resolve`,
        body: { action: command },
      };
      break;
    case "unsuspend":
      request = { method: "POST", path: `/admin/accounts/${requireId(argument, "account", command)}/unsuspend` };
      break;
    case "delete-account":
      request = { method: "POST", path: `/admin/accounts/${requireId(argument, "account", command)}/delete` };
      break;
    default:
      throw new AdminCliError("unknown command");
  }

  const target = resolveAdminTarget(values.url, io.env.ADMIN_URL);
  io.err(`server: ${target.origin}${target.source === "default" ? " (default)" : ` (from ${target.source})`}`);
  const { token, source } = await resolveToken(target, {
    env: io.env.ADMIN_TOKEN,
    readDotEnv: io.readDotEnv,
    prompt: io.prompt,
  });
  io.err(`token: from ${source === "prompt" ? "the prompt" : source}`);

  const data = await call(io, target, token, request.method, request.path, request.body);
  switch (command) {
    case "reports": {
      const status = argument ?? "open";
      const { reports } = data as { reports: AdminReport[] };
      io.out(`${reports.length} report(s)${status === "all" ? "" : ` with status ${status}`}`);
      for (const report of reports) printReport(io, report);
      return;
    }
    case "dismiss":
    case "suspend": {
      const { report } = data as { report: AdminReport };
      io.out(command === "suspend" ? "✓ account suspended, report actioned" : "✓ report dismissed");
      printReport(io, report);
      return;
    }
    case "delete-account":
      io.out("✓ account deleted: its record and its blocks are gone, and it cannot be recovered");
      io.out("  reports about it stay, without its id, until they are 90 days old");
      return;
    default: {
      const { accountId } = data as { accountId: string };
      io.out(`✓ ${accountId} is no longer suspended`);
    }
  }
}

/** Runs one admin command. Returns the exit code; errors are written with io.err. */
export async function runAdmin(io: AdminIo): Promise<number> {
  try {
    await run(io);
    return 0;
  } catch (err) {
    if (err instanceof AdminCliError) {
      io.err(`error: ${err.message}`);
      if (err.exitCode === 2) io.err(`\n${USAGE}`);
      return err.exitCode;
    }
    // Not one of ours: only its kind is printed, never a message that could hold request data.
    io.err(`error: unexpected ${err instanceof Error ? err.name : "failure"}`);
    return 1;
  }
}
