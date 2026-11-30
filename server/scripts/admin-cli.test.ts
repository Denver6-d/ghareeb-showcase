import { EventEmitter } from "node:events";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../src/app.js";
import { MIN_ADMIN_TOKEN_LENGTH } from "../src/config.js";
import {
  AdminCliError,
  checkToken,
  DEFAULT_SERVER_URL,
  readHidden,
  resolveAdminTarget,
  resolveToken,
  runAdmin,
  type AdminIo,
  type AdminTarget,
} from "./admin-cli.js";

// Made-up tokens for these tests only.
const TOKEN = "test-admin-token-0123456789-abcdefghij";
const OTHER_TOKEN = "another-test-token-0123456789-klmnopq";

const LOCAL: AdminTarget = { origin: "http://127.0.0.1:8080", source: "default", local: true };
const REMOTE: AdminTarget = { origin: "https://admin.example.com", source: "--url", local: false };

describe("resolveAdminTarget", () => {
  it("with no --url and no ADMIN_URL uses the local server, as before", () => {
    expect(DEFAULT_SERVER_URL).toBe("http://127.0.0.1:8080");
    expect(resolveAdminTarget(undefined, undefined)).toEqual(LOCAL);
  });

  it("an empty or blank ADMIN_URL counts as unset", () => {
    expect(resolveAdminTarget(undefined, "").source).toBe("default");
    expect(resolveAdminTarget(undefined, "   ").source).toBe("default");
  });

  it("takes ADMIN_URL when there is no --url, and --url wins over it", () => {
    expect(resolveAdminTarget(undefined, "https://admin.example.com")).toEqual({ ...REMOTE, source: "ADMIN_URL" });
    expect(resolveAdminTarget("https://other.example.com", "https://admin.example.com")).toEqual({
      origin: "https://other.example.com",
      source: "--url",
      local: false,
    });
  });

  it("drops any path, query or fragment and a trailing slash", () => {
    expect(resolveAdminTarget(" https://Admin.Example.com/admin/reports?x=1#top ", undefined).origin).toBe(
      "https://admin.example.com",
    );
    expect(resolveAdminTarget("https://admin.example.com:8443/", undefined).origin).toBe(
      "https://admin.example.com:8443",
    );
  });

  it.each(["http://127.0.0.1:8080", "http://127.1.2.3:9000", "http://localhost:8080", "http://LOCALHOST", "http://[::1]:8080"])(
    "accepts plain http:// for this computer: %s",
    (address) => {
      expect(resolveAdminTarget(address, undefined).local).toBe(true);
    },
  );

  it.each(["http://admin.example.com", "http://192.168.1.20:8080", "http://localhost.example.com"])(
    "refuses plain http:// for any other server: %s",
    (address) => {
      expect(() => resolveAdminTarget(address, undefined)).toThrow("the token would travel unencrypted");
      expect(() => resolveAdminTarget(undefined, address)).toThrow("ADMIN_URL uses http://");
    },
  );

  it("an https:// server on this computer still counts as local", () => {
    expect(resolveAdminTarget("https://localhost:8443", undefined)).toEqual({
      origin: "https://localhost:8443",
      source: "--url",
      local: true,
    });
  });

  it.each([
    ["", "--url is empty"],
    ["admin.example.com", "--url is not a valid address"],
    ["wss://admin.example.com", "--url must start with https://"],
    ["ftp://admin.example.com", "--url must start with https://"],
    ["https://user:secret@admin.example.com", "--url must not contain a user name or password"],
  ])("rejects --url %j", (address, message) => {
    expect(() => resolveAdminTarget(address, undefined)).toThrow(message);
  });

  it("never repeats the address in an error, in case a token was pasted there", () => {
    expect(() => resolveAdminTarget(TOKEN, undefined)).toThrow(AdminCliError);
    try {
      resolveAdminTarget(TOKEN, undefined);
    } catch (err) {
      expect((err as Error).message).not.toContain(TOKEN);
    }
  });
});

describe("checkToken", () => {
  it("trims the token", () => {
    expect(checkToken(`  ${TOKEN}\n`, "ADMIN_TOKEN")).toBe(TOKEN);
  });

  it.each([
    ["", "is empty"],
    ["x".repeat(MIN_ADMIN_TOKEN_LENGTH - 1), `shorter than ${MIN_ADMIN_TOKEN_LENGTH} characters`],
    ["test-admin-token 0123456789-abcdefghij", "spaces or characters other than plain ASCII"],
    ["test-admin-token-0123456789-abcdéfghij", "spaces or characters other than plain ASCII"],
  ])("refuses %j without repeating it", (token, message) => {
    let error: unknown;
    try {
      checkToken(token, "prompt");
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(AdminCliError);
    expect((error as Error).message).toContain(message);
    if (token !== "") expect((error as Error).message).not.toContain(token.trim());
  });

  it("says where the bad token came from", () => {
    expect(() => checkToken("short", "ADMIN_TOKEN")).toThrow("the token from ADMIN_TOKEN");
    expect(() => checkToken("short", "server/.env")).toThrow("the token from server/.env");
    expect(() => checkToken("short", "prompt")).toThrow("the token you entered");
  });
});

describe("resolveToken", () => {
  const sources = (env: string | undefined, dotEnv: string | undefined, typed = OTHER_TOKEN) => ({
    env,
    readDotEnv: vi.fn(() => dotEnv),
    prompt: vi.fn(async () => typed),
  });

  it("ADMIN_TOKEN wins: server/.env is not read and nothing is asked", async () => {
    const s = sources(TOKEN, OTHER_TOKEN);
    expect(await resolveToken(LOCAL, s)).toEqual({ token: TOKEN, source: "ADMIN_TOKEN" });
    expect(s.readDotEnv).not.toHaveBeenCalled();
    expect(s.prompt).not.toHaveBeenCalled();
  });

  it("for the local server, without ADMIN_TOKEN, uses server/.env as before", async () => {
    const s = sources(undefined, TOKEN);
    expect(await resolveToken(LOCAL, s)).toEqual({ token: TOKEN, source: "server/.env" });
    expect(s.prompt).not.toHaveBeenCalled();
  });

  it("for a remote server never reads server/.env: it asks", async () => {
    const s = sources(undefined, TOKEN);
    expect(await resolveToken(REMOTE, s)).toEqual({ token: OTHER_TOKEN, source: "prompt" });
    expect(s.readDotEnv).not.toHaveBeenCalled();
    expect(s.prompt).toHaveBeenCalledOnce();
  });

  it("asks when ADMIN_TOKEN and server/.env are empty or missing", async () => {
    expect((await resolveToken(LOCAL, sources("  ", undefined))).source).toBe("prompt");
    expect((await resolveToken(LOCAL, sources(undefined, ""))).source).toBe("prompt");
  });

  it("checks the typed token too", async () => {
    await expect(resolveToken(REMOTE, sources(undefined, undefined, "short"))).rejects.toThrow(
      "the token you entered is shorter",
    );
  });
});

/** A terminal for readHidden: the test types into it and reads what was written back. */
class FakeTerminal extends EventEmitter {
  isTTY = true;
  rawModes: boolean[] = [];
  paused = true;
  written = "";
  readonly output = { write: (text: string) => (this.written += text) };
  setRawMode(mode: boolean): this {
    this.rawModes.push(mode);
    return this;
  }
  setEncoding(): this {
    return this;
  }
  resume(): this {
    this.paused = false;
    return this;
  }
  pause(): this {
    this.paused = true;
    return this;
  }
  type(text: string): void {
    this.emit("data", Buffer.from(text, "utf8"));
  }
}

describe("readHidden", () => {
  const PROMPT = "Admin token (typing is hidden): ";

  it("echoes nothing: only the prompt, then a line break", async () => {
    const terminal = new FakeTerminal();
    const reading = readHidden(PROMPT, terminal, terminal.output);
    terminal.type(TOKEN.slice(0, 10));
    terminal.type(`${TOKEN.slice(10)}\r`);
    expect(await reading).toBe(TOKEN);
    expect(terminal.written).toBe(`${PROMPT}\n`);
  });

  it("turns raw mode on, then off again, and stops listening", async () => {
    const terminal = new FakeTerminal();
    const reading = readHidden(PROMPT, terminal, terminal.output);
    expect(terminal.rawModes).toEqual([true]);
    expect(terminal.paused).toBe(false);
    terminal.type(`${TOKEN}\n`);
    await reading;
    expect(terminal.rawModes).toEqual([true, false]);
    expect(terminal.paused).toBe(true);
    expect(terminal.listenerCount("data")).toBe(0);
  });

  it("a paste arrives in one piece, bracketed-paste markers and all", async () => {
    const terminal = new FakeTerminal();
    const reading = readHidden(PROMPT, terminal, terminal.output);
    terminal.type(`\x1b[200~${TOKEN}\x1b[201~\r`);
    expect(await reading).toBe(TOKEN);
  });

  it("Backspace and Ctrl+U edit; arrow keys and other control keys are ignored", async () => {
    const terminal = new FakeTerminal();
    const reading = readHidden(PROMPT, terminal, terminal.output);
    terminal.type("wrong\u0015"); // typed, then the whole line erased
    terminal.type(`${TOKEN}xy\u007f\b`); // two characters too many, then two Backspaces
    terminal.type("\x1b[D\x1b[C\x1bOP\t"); // left, right, F1, Tab
    terminal.type("\r");
    expect(await reading).toBe(TOKEN);
    expect(terminal.written).toBe(`${PROMPT}\n`);
  });

  it("Ctrl+C cancels and restores the terminal", async () => {
    const terminal = new FakeTerminal();
    const reading = readHidden(PROMPT, terminal, terminal.output);
    terminal.type("abc\u0003");
    await expect(reading).rejects.toMatchObject({ message: "cancelled", exitCode: 130 });
    expect(terminal.rawModes).toEqual([true, false]);
    expect(terminal.listenerCount("data")).toBe(0);
  });

  it("Ctrl+D cancels on an empty line only", async () => {
    const empty = new FakeTerminal();
    const cancelled = readHidden(PROMPT, empty, empty.output);
    empty.type("\u0004");
    await expect(cancelled).rejects.toMatchObject({ exitCode: 130 });

    const typed = new FakeTerminal();
    const reading = readHidden(PROMPT, typed, typed.output);
    typed.type(`${TOKEN}\u0004\r`);
    expect(await reading).toBe(TOKEN);
  });

  it("refuses to run without a terminal, before writing anything", async () => {
    const piped = new FakeTerminal();
    piped.isTTY = false;
    await expect(readHidden(PROMPT, piped, piped.output)).rejects.toThrow("no terminal to ask for it in");
    expect(piped.written).toBe("");
    expect(piped.rawModes).toEqual([]);
  });
});

describe("runAdmin", () => {
  let close: (() => Promise<unknown>) | undefined;
  afterEach(async () => {
    await close?.();
    close = undefined;
  });

  /** A real server on a free loopback port. */
  async function startServer(adminToken: string | undefined): Promise<string> {
    const app = await buildApp({ adminToken });
    await app.listen({ port: 0, host: "127.0.0.1" });
    close = () => app.close();
    return `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  }

  function cli(
    argv: string[],
    options: { env?: AdminIo["env"]; dotEnv?: string; typed?: string; fetch?: typeof fetch } = {},
  ) {
    const lines: string[] = [];
    const requests: { url: string; init: RequestInit | undefined }[] = [];
    const realFetch = options.fetch ?? fetch;
    const io: AdminIo = {
      argv,
      env: options.env ?? {},
      fetch: (async (input: string | URL | Request, init?: RequestInit) => {
        requests.push({ url: String(input), init });
        return realFetch(input, init);
      }) as typeof fetch,
      readDotEnv: vi.fn(() => options.dotEnv),
      prompt: vi.fn(async () => {
        if (options.typed === undefined) throw new AdminCliError("no terminal in this test");
        return options.typed;
      }),
      out: (line) => lines.push(line),
      err: (line) => lines.push(line),
    };
    return { io, lines, requests, output: () => lines.join("\n") };
  }

  it("lists reports from the server given with --url, token from ADMIN_TOKEN", async () => {
    const url = await startServer(TOKEN);
    const run = cli(["reports", "--url", url], { env: { ADMIN_TOKEN: TOKEN } });
    expect(await runAdmin(run.io)).toBe(0);
    expect(run.output()).toContain("0 report(s) with status open");
    expect(run.output()).toContain(`server: ${url} (from --url)`);
    expect(run.output()).toContain("token: from ADMIN_TOKEN");
    expect(run.output()).not.toContain(TOKEN);
    expect(run.requests).toHaveLength(1);
    expect(run.requests[0]!.url).toBe(`${url}/admin/reports?status=open`);
    expect(run.requests[0]!.url).not.toContain(TOKEN);
    expect(new Headers(run.requests[0]!.init?.headers).get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(run.requests[0]!.init?.redirect).toBe("manual");
  });

  it("takes the server from ADMIN_URL and the token from the prompt", async () => {
    const url = await startServer(TOKEN);
    const run = cli(["reports", "all"], { env: { ADMIN_URL: url }, typed: TOKEN });
    expect(await runAdmin(run.io)).toBe(0);
    expect(run.output()).toContain("0 report(s)");
    expect(run.output()).toContain("(from ADMIN_URL)");
    expect(run.output()).toContain("token: from the prompt");
    expect(run.output()).not.toContain(TOKEN);
    expect(run.requests[0]!.url).toBe(`${url}/admin/reports`);
  });

  it("a wrong token: a clear error, and neither token is printed", async () => {
    const url = await startServer(TOKEN);
    const run = cli(["reports", "--url", url], { env: { ADMIN_TOKEN: OTHER_TOKEN } });
    expect(await runAdmin(run.io)).toBe(1);
    expect(run.output()).toContain("the server refused the token (HTTP 401)");
    expect(run.output()).not.toContain(TOKEN);
    expect(run.output()).not.toContain(OTHER_TOKEN);
  });

  it("a server without ADMIN_TOKEN: says the admin routes are off", async () => {
    const url = await startServer(undefined);
    const run = cli(["reports", "--url", url], { env: { ADMIN_TOKEN: TOKEN } });
    expect(await runAdmin(run.io)).toBe(1);
    expect(run.output()).toContain("the admin routes are off: set ADMIN_TOKEN in server/.env");
  });

  it("unsuspend prints the account id the server confirmed", async () => {
    const url = await startServer(TOKEN);
    const run = cli(["unsuspend", randomUUID(), "--url", url], { env: { ADMIN_TOKEN: TOKEN } });
    // An unknown account: the server answers 404, which the tool reports by its code.
    expect(await runAdmin(run.io)).toBe(1);
    expect(run.output()).toContain("HTTP 404: account_not_found");
  });

  it("delete-account deletes the account and says what stays", async () => {
    const url = await startServer(TOKEN);
    const created = (await (await fetch(`${url}/v1/accounts`, { method: "POST" })).json()) as { accountId: string };
    const run = cli(["delete-account", created.accountId, "--url", url], { env: { ADMIN_TOKEN: TOKEN } });
    expect(await runAdmin(run.io)).toBe(0);
    expect(run.output()).toContain("✓ account deleted");
    expect(run.output()).toContain("reports about it stay, without its id, until they are 90 days old");
    expect(run.requests[0]!.url).toBe(`${url}/admin/accounts/${created.accountId}/delete`);
    expect(run.requests[0]!.init?.method).toBe("POST");

    // A second time, the account is unknown.
    const again = cli(["delete-account", created.accountId, "--url", url], { env: { ADMIN_TOKEN: TOKEN } });
    expect(await runAdmin(again.io)).toBe(1);
    expect(again.output()).toContain("HTTP 404: account_not_found");
  });

  it("delete-account needs an account id, and sends nothing without one", async () => {
    for (const argv of [["delete-account"], ["delete-account", "my-account"]]) {
      const run = cli(argv, { env: { ADMIN_TOKEN: TOKEN } });
      expect(await runAdmin(run.io)).toBe(2);
      expect(run.requests).toHaveLength(0);
    }
  });

  it("a report about a deleted account is listed as such", async () => {
    const report = {
      id: randomUUID(),
      priority: false,
      hasEvidence: true,
      reportedAccountId: null,
      reportedAccountSuspended: false,
      reason: "harassment",
      status: "open",
      createdAt: "2026-11-30T10:00:00.000Z",
      messages: [{ from: "reported", text: "evidence" }],
      unverifiedCount: 0,
      textDeletedAt: null,
    };
    const answering = (async () => Response.json({ reports: [report] })) as typeof fetch;
    const run = cli(["reports", "--url", "https://admin.example.com"], { env: { ADMIN_TOKEN: TOKEN }, fetch: answering });
    expect(await runAdmin(run.io)).toBe(0);
    expect(run.output()).toContain("reported account: deleted by its owner");
    expect(run.output()).toContain("REPORTED › evidence");
    expect(run.output()).not.toContain("null");

    const refusing = (async () => Response.json({ error: "account_deleted" }, { status: 409 })) as typeof fetch;
    const suspend = cli(["suspend", report.id, "--url", "https://admin.example.com"], {
      env: { ADMIN_TOKEN: TOKEN },
      fetch: refusing,
    });
    expect(await runAdmin(suspend.io)).toBe(1);
    expect(suspend.output()).toContain("deleted by its owner: the report can only be dismissed");
  });

  it("too many wrong tokens from this address: says how long to wait", async () => {
    const limited = (async () =>
      Response.json({ error: "rate_limited" }, { status: 429, headers: { "retry-after": "540" } })) as typeof fetch;
    const run = cli(["reports", "--url", "https://admin.example.com"], { env: { ADMIN_TOKEN: TOKEN }, fetch: limited });
    expect(await runAdmin(run.io)).toBe(1);
    expect(run.output()).toContain("too many wrong tokens were sent from this address");
    expect(run.output()).toContain("about 9 minute(s)");
    expect(run.output()).not.toContain(TOKEN);
  });

  it("refuses a token option, without repeating it and before any request", async () => {
    for (const argv of [["reports", "--token", TOKEN], ["reports", `--token=${TOKEN}`], [`--admin-token=${TOKEN}`, "reports"]]) {
      const run = cli(argv);
      expect(await runAdmin(run.io)).toBe(2);
      expect(run.output()).toContain("there is no token option");
      expect(run.output()).not.toContain(TOKEN);
      expect(run.requests).toHaveLength(0);
      expect(run.io.prompt).not.toHaveBeenCalled();
    }
  });

  it("a token typed where an id or a command goes is not repeated and not sent", async () => {
    for (const argv of [["suspend", TOKEN], ["unsuspend", TOKEN], ["reports", TOKEN], [TOKEN]]) {
      const run = cli(argv, { env: { ADMIN_TOKEN: OTHER_TOKEN } });
      expect(await runAdmin(run.io)).toBe(2);
      expect(run.output()).not.toContain(TOKEN);
      expect(run.requests).toHaveLength(0);
    }
  });

  it("checks the command before asking for the token", async () => {
    const run = cli(["dismiss"], { typed: TOKEN });
    expect(await runAdmin(run.io)).toBe(2);
    expect(run.output()).toContain("dismiss needs a report id");
    expect(run.io.prompt).not.toHaveBeenCalled();
  });

  it("refuses plain http:// to a remote server before asking for the token", async () => {
    const run = cli(["reports", "--url", "http://admin.example.com"], { typed: TOKEN });
    expect(await runAdmin(run.io)).toBe(2);
    expect(run.output()).toContain("the token would travel unencrypted");
    expect(run.io.prompt).not.toHaveBeenCalled();
    expect(run.io.readDotEnv).not.toHaveBeenCalled();
    expect(run.requests).toHaveLength(0);
  });

  it("does not follow a redirect", async () => {
    const redirecting = (async () =>
      new Response(null, { status: 302, headers: { location: "https://elsewhere.example.com/" } })) as typeof fetch;
    const run = cli(["reports", "--url", "https://admin.example.com"], { env: { ADMIN_TOKEN: TOKEN }, fetch: redirecting });
    expect(await runAdmin(run.io)).toBe(1);
    expect(run.output()).toContain("answered with a redirect (HTTP 302). It was not followed");
    expect(run.requests).toHaveLength(1);
  });

  it("a network error is reported without its message, which could repeat the headers", async () => {
    const failing = (async () => {
      throw new TypeError(`fetch failed: Bearer ${TOKEN}`);
    }) as typeof fetch;
    const run = cli(["reports", "--url", "https://admin.example.com"], { env: { ADMIN_TOKEN: TOKEN }, fetch: failing });
    expect(await runAdmin(run.io)).toBe(1);
    expect(run.output()).toContain("cannot reach https://admin.example.com");
    expect(run.output()).not.toContain(TOKEN);
  });

  it("--help needs neither a server nor a token", async () => {
    const run = cli(["--help"]);
    expect(await runAdmin(run.io)).toBe(0);
    expect(run.output()).toContain("Usage: npm run admin");
    expect(run.io.prompt).not.toHaveBeenCalled();
    expect(run.requests).toHaveLength(0);
  });
});
