import { createHash, randomBytes, randomUUID } from "node:crypto";

export interface Account {
  readonly id: string;
  /** SHA-256 of the token, hex. The token itself is never stored. */
  readonly tokenHash: string;
  readonly createdAt: Date;
  /** How many times chat partners have thanked this account. */
  readonly thanksCount: number;
  /** A suspended account cannot join the queue. Set by reports or by the admin. */
  readonly suspended: boolean;
  /**
   * The day of the last sign-in, as "YYYY-MM-DD" in UTC. A date and never a time: it exists
   * only so that accounts unused for a long time can be found. Absent until the first sign-in.
   */
  readonly lastSeenAt?: string;
}

/**
 * Storage for accounts. Two implementations: InMemoryAccountStore below (tests, and development
 * without a database) and PgAccountStore (src/db/account-store.ts). Both pass the same
 * contract tests (accounts.contract.ts).
 *
 * A method may reject when the storage is unreachable. Callers must handle that: see
 * storeErrorCode in src/db/errors.ts.
 */
export interface AccountStore {
  insert(account: Account): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<Account | undefined>;
  /** Adds one to the account's thanksCount. Returns the new count, or undefined if unknown. */
  incrementThanks(accountId: string): Promise<number | undefined>;
  findById(accountId: string): Promise<Account | undefined>;
  /** Returns false if the account is unknown. */
  setSuspended(accountId: string, suspended: boolean): Promise<boolean>;
  /**
   * Records the day ("YYYY-MM-DD", see utcDay) of a sign-in. Writes only if the stored day is
   * different, so an account is written at most once per day. Unknown accounts are ignored.
   */
  markSeen(accountId: string, day: string): Promise<void>;
  /**
   * Deletes the account: its id, its token hash and everything else in its record. The token
   * stops working at once. Returns false if the account is unknown (already deleted).
   */
  delete(accountId: string): Promise<boolean>;
  /**
   * The ids of accounts whose last sign-in was on a day before `beforeDay` ("YYYY-MM-DD"). An
   * account that never signed in counts by the day it was created (UTC). The longest-unused
   * come first, at most `limit` of them.
   */
  listInactive(beforeDay: string, limit: number): Promise<string[]>;
}

/** The date of a moment in UTC, with no time: "2026-11-28". */
export function utcDay(moment: Date): string {
  return moment.toISOString().slice(0, 10);
}

/**
 * The day `months` calendar months before a moment, in UTC: 12 months before 2026-11-30 is
 * 2025-11-30. When that month is shorter, its last day: one month before 2026-03-31 is
 * 2026-02-28. Accounts last seen BEFORE this day are inactive (AccountStore.listInactive).
 */
export function inactiveBeforeDay(now: Date, months: number): string {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() - months;
  const lastDayOfThatMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(now.getUTCDate(), lastDayOfThatMonth);
  return utcDay(new Date(Date.UTC(year, month, day)));
}

export class InMemoryAccountStore implements AccountStore {
  private readonly byTokenHash = new Map<string, Account>();
  private readonly byId = new Map<string, Account>();

  async insert(account: Account): Promise<void> {
    this.put(account);
  }

  async findByTokenHash(tokenHash: string): Promise<Account | undefined> {
    return this.byTokenHash.get(tokenHash);
  }

  async incrementThanks(accountId: string): Promise<number | undefined> {
    const account = this.byId.get(accountId);
    if (!account) return undefined;
    const updated: Account = { ...account, thanksCount: account.thanksCount + 1 };
    this.put(updated);
    return updated.thanksCount;
  }

  async findById(accountId: string): Promise<Account | undefined> {
    return this.byId.get(accountId);
  }

  async setSuspended(accountId: string, suspended: boolean): Promise<boolean> {
    const account = this.byId.get(accountId);
    if (!account) return false;
    this.put({ ...account, suspended });
    return true;
  }

  async markSeen(accountId: string, day: string): Promise<void> {
    const account = this.byId.get(accountId);
    if (!account || account.lastSeenAt === day) return;
    this.put({ ...account, lastSeenAt: day });
  }

  async delete(accountId: string): Promise<boolean> {
    const account = this.byId.get(accountId);
    if (!account) return false;
    this.byId.delete(accountId);
    this.byTokenHash.delete(account.tokenHash);
    return true;
  }

  async listInactive(beforeDay: string, limit: number): Promise<string[]> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(beforeDay)) return [];
    const lastUsed = (account: Account): string => account.lastSeenAt ?? utcDay(account.createdAt);
    return [...this.byId.values()]
      .filter((account) => lastUsed(account) < beforeDay)
      .sort((a, b) => lastUsed(a).localeCompare(lastUsed(b)) || a.id.localeCompare(b.id))
      .slice(0, Math.max(0, limit))
      .map((account) => account.id);
  }

  /** Everything the store holds. Used by tests to prove no token is kept. */
  snapshot(): Account[] {
    return [...this.byId.values()];
  }

  private put(account: Account): void {
    this.byTokenHash.set(account.tokenHash, account);
    this.byId.set(account.id, account);
  }
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export interface NewAccount {
  readonly accountId: string;
  /** Shown to the client once. Only its hash is stored. */
  readonly token: string;
}

export async function createAccount(store: AccountStore): Promise<NewAccount> {
  const accountId = randomUUID();
  const token = randomBytes(32).toString("base64url");
  await store.insert({
    id: accountId,
    tokenHash: hashToken(token),
    createdAt: new Date(),
    thanksCount: 0,
    suspended: false,
  });
  return { accountId, token };
}

/** Returns the account for a valid token, or undefined. */
export async function authenticate(store: AccountStore, token: string): Promise<Account | undefined> {
  return store.findByTokenHash(hashToken(token));
}
