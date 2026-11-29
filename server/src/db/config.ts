import { isProduction } from "../config.js";

// Where the database is. DATABASE_URL holds a password: it is read here and passed on, and it
// is never logged or put in an error message.

export interface DatabaseConfig {
  /**
   * The PostgreSQL connection URL. undefined: no database, so accounts, blocks and reports are
   * kept in memory and lost on restart (development only). Never log this value.
   */
  readonly url: string | undefined;
}

/**
 * Reads DATABASE_URL. Without it the server may only run in development: when
 * NODE_ENV=production it refuses to start, because nothing would be saved.
 */
export function loadDatabaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const url = env["DATABASE_URL"]?.trim();
  if (url === undefined || url === "") {
    if (isProduction(env)) {
      throw new Error("DATABASE_URL is required when NODE_ENV=production: without it nothing is saved");
    }
    return { url: undefined };
  }
  // The message never repeats the value: it contains the database password.
  if (!isPostgresUrl(url)) {
    throw new Error("DATABASE_URL must be a PostgreSQL URL (postgres://user:password@host:port/database)");
  }
  return { url };
}

function isPostgresUrl(value: string): boolean {
  try {
    const { protocol, hostname } = new URL(value);
    return (protocol === "postgres:" || protocol === "postgresql:") && hostname !== "";
  } catch {
    return false;
  }
}
