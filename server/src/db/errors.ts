// Database failures, reduced to a code.
//
// PRIVACY: a database error must never be logged or passed on as it is. Its message can quote
// a row ("Key (token_hash)=(…) already exists"), and Drizzle's error holds the whole query with
// its parameters, which can be a token hash or reported chat text. Only the short code leaves
// this module: a PostgreSQL SQLSTATE such as "57P01", or a system code such as "ECONNREFUSED".

/**
 * Thrown by a PostgreSQL store when a query fails. It carries the code and nothing else: no
 * query, no parameters, no original message, and no `cause`.
 */
export class StoreUnavailableError extends Error {
  readonly code: string;

  constructor(code: string) {
    super("the data store is unavailable");
    this.name = "StoreUnavailableError";
    this.code = code;
  }
}

const CODE = /^[A-Za-z0-9_]{1,40}$/;

/**
 * The code of a database error: the first `code` found on the error or along its `cause`
 * chain. "unknown" if there is none. Never returns any other part of the error.
 */
export function databaseErrorCode(err: unknown): string {
  let current: unknown = err;
  for (let depth = 0; depth < 6 && typeof current === "object" && current !== null; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && CODE.test(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return "unknown";
}

/**
 * The code to log when a store call failed, whatever was thrown. Call sites use it so that an
 * error never reaches a log as an object.
 */
export function storeErrorCode(err: unknown): string {
  return err instanceof StoreUnavailableError ? err.code : databaseErrorCode(err);
}

/** Runs a query and turns any failure into a StoreUnavailableError with the code only. */
export async function guarded<T>(query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch (err) {
    throw new StoreUnavailableError(databaseErrorCode(err));
  }
}
