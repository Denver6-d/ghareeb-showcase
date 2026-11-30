// Where the test partner connects: from --url, else PARTNER_URL, else the local server.

/** The address `npm run partner` uses with no --url and no PARTNER_URL: the local dev server. */
export const DEFAULT_SERVER_URL = "http://127.0.0.1:8080";
/** The server's routes (src/app.ts). */
export const ACCOUNTS_PATH = "/v1/accounts";
export const WS_PATH = "/v1/ws";

export interface ServerAddress {
  /** Scheme, host and port only, e.g. https://ghareeb.example.com. */
  origin: string;
  /** POST here to create an account. */
  accountsUrl: string;
  /** The WebSocket: ws:// for http://, wss:// (TLS) for https://. */
  wsUrl: string;
  /** Where the address came from, so the tool can say so. */
  source: "--url" | "PARTNER_URL" | "default";
}

/**
 * Picks the server address: the --url flag wins, then the PARTNER_URL environment variable
 * (an empty one counts as unset), then DEFAULT_SERVER_URL. Only http:// and https:// are accepted.
 * Any path, query or fragment is dropped: the server's own paths are always used.
 * Throws an Error with a message for the user when the address is not usable.
 */
export function resolveServerAddress(flag: string | undefined, env: string | undefined): ServerAddress {
  let raw: string;
  let source: ServerAddress["source"];
  if (flag !== undefined) {
    raw = flag.trim();
    source = "--url";
    if (raw === "") throw new Error("--url is empty");
  } else if (env !== undefined && env.trim() !== "") {
    raw = env.trim();
    source = "PARTNER_URL";
  } else {
    raw = DEFAULT_SERVER_URL;
    source = "default";
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${source} "${raw}" is not a valid URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${source} must start with http:// or https:// (the tool picks ws:// or wss:// itself)`);
  }

  const wsScheme = url.protocol === "https:" ? "wss:" : "ws:";
  return {
    origin: url.origin,
    accountsUrl: url.origin + ACCOUNTS_PATH,
    wsUrl: `${wsScheme}//${url.host}${WS_PATH}`,
    source,
  };
}
