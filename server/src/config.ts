export interface Config {
  readonly port: number;
  readonly host: string;
  /** Below this many online users, the server sends `online: null` so the app shows nothing. */
  readonly onlineDisplayMin: number;
  /** Bearer token for the admin routes. undefined: the admin routes do not exist. Never log it. */
  readonly adminToken: string | undefined;
  /** Reported message text is deleted this many days after the report. */
  readonly reportRetentionDays: number;
}

export const DEFAULT_PORT = 8080;
export const DEFAULT_ONLINE_DISPLAY_MIN = 10;
export const DEFAULT_REPORT_RETENTION_DAYS = 90;

/** An admin token shorter than this is refused at startup: it could be guessed. */
export const MIN_ADMIN_TOKEN_LENGTH = 24;

/** Listen on all interfaces so a phone on the same Wi-Fi can reach the server. */
export const LISTEN_HOST = "0.0.0.0";

/** Account creation: at most this many per IP per window. */
export const ACCOUNT_CREATION_LIMIT = { max: 5, windowMs: 60 * 60 * 1000 } as const;

/** Chat messages: at most this many per connection per window. */
export const MESSAGE_RATE_LIMIT = { max: 5, windowMs: 3000 } as const;

/** Typing signals: at most this many per connection per window. The rest are dropped silently. */
export const TYPING_RATE_LIMIT = { max: 1, windowMs: 2000 } as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Reports: at most this many per account per window. */
export const REPORT_RATE_LIMIT = { max: 10, windowMs: DAY_MS } as const;

/** An account is suspended when this many different accounts report it within the window. */
export const SUSPENSION_RULE = { distinctReporters: 3, windowMs: DAY_MS } as const;

/** How often reported text older than the retention period is deleted. */
export const REPORT_PURGE_INTERVAL_MS = 60 * 60 * 1000;

/** A socket must send its auth message within this time. */
export const AUTH_TIMEOUT_MS = 5000;

/**
 * Largest WebSocket frame the server accepts. A report carries up to 50 messages of up to
 * 1000 characters, so it needs far more room than a chat message.
 */
export const MAX_PAYLOAD_BYTES = 256 * 1024;

/** How often the server pings sockets to detect dead connections. */
export const HEARTBEAT_INTERVAL_MS = 30_000;

/** The online count is re-sent at most this often, and only to connections whose value changed. */
export const PRESENCE_INTERVAL_MS = 15_000;

/** How long a chat waits for a disconnected member to come back before it ends. */
export const RECONNECT_GRACE_MS = 30_000;

/**
 * How long after a chat ends its members can still thank, report or block. The message seals
 * used to verify reports are kept for the same time.
 */
export const AFTER_CHAT_WINDOW_MS = 10 * 60 * 1000;

/**
 * True when NODE_ENV=production. In production the server refuses to start without a database
 * (DATABASE_URL) or without the moderation key (OPENAI_API_KEY): in development both are
 * optional and only log a warning.
 */
export function isProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return env["NODE_ENV"]?.trim() === "production";
}

/** Loads `.env` from the current directory into process.env, if the file exists. */
export function loadEnvFile(): void {
  try {
    process.loadEnvFile();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
}

function readInteger(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function readAdminToken(env: NodeJS.ProcessEnv): string | undefined {
  const token = env["ADMIN_TOKEN"]?.trim();
  if (token === undefined || token === "") return undefined;
  if (token.length < MIN_ADMIN_TOKEN_LENGTH) {
    // The message never contains the token.
    throw new Error(`ADMIN_TOKEN must be at least ${MIN_ADMIN_TOKEN_LENGTH} characters long`);
  }
  return token;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: readInteger(env, "PORT", DEFAULT_PORT, 1, 65535),
    host: LISTEN_HOST,
    onlineDisplayMin: readInteger(
      env,
      "ONLINE_DISPLAY_MIN",
      DEFAULT_ONLINE_DISPLAY_MIN,
      0,
      Number.MAX_SAFE_INTEGER,
    ),
    adminToken: readAdminToken(env),
    reportRetentionDays: readInteger(env, "REPORT_RETENTION_DAYS", DEFAULT_REPORT_RETENTION_DAYS, 1, 3650),
  };
}
