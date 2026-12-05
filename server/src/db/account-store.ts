import { and, asc, eq, isNull, ne, or, sql } from "drizzle-orm";
import type { Account, AccountStore } from "../accounts.js";
import type { Database } from "./client.js";
import { guarded } from "./errors.js";
import { accounts } from "./schema.js";

// Accounts in PostgreSQL. It behaves exactly like InMemoryAccountStore: both pass the tests in
// src/accounts.contract.ts.
//
// PRIVACY: only the SHA-256 hash of a token is ever written or compared. Every query runs
// inside `guarded`, so a failure leaves this class as a StoreUnavailableError holding a code
// and nothing else: no query text, no parameters.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type AccountRow = typeof accounts.$inferSelect;

function toAccount(row: AccountRow): Account {
  const account: Account = {
    id: row.id,
    tokenHash: row.tokenHash,
    createdAt: row.createdAt,
    thanksCount: row.thanksCount,
    suspended: row.suspended,
  };
  return row.lastSeenAt === null ? account : { ...account, lastSeenAt: row.lastSeenAt };
}

export class PgAccountStore implements AccountStore {
  private readonly db: Database;
  private readonly now: () => Date;

  /** `now` is the clock used for suspended_at. Tests pass their own. */
  constructor(db: Database, now: () => Date = () => new Date()) {
    this.db = db;
    this.now = now;
  }

  async insert(account: Account): Promise<void> {
    await guarded(() =>
      this.db.insert(accounts).values({
        id: account.id,
        tokenHash: account.tokenHash,
        createdAt: account.createdAt,
        thanksCount: account.thanksCount,
        suspended: account.suspended,
        suspendedAt: account.suspended ? this.now() : null,
        lastSeenAt: account.lastSeenAt ?? null,
      }),
    );
  }

  async findByTokenHash(tokenHash: string): Promise<Account | undefined> {
    // Anything that is not a hash cannot be in the table: no need to ask.
    if (!SHA256_HEX.test(tokenHash)) return undefined;
    const rows = await guarded(() =>
      this.db.select().from(accounts).where(eq(accounts.tokenHash, tokenHash)).limit(1),
    );
    const row = rows[0];
    return row ? toAccount(row) : undefined;
  }

  async findById(accountId: string): Promise<Account | undefined> {
    // The id column is a uuid: any other text would be an error in PostgreSQL, not "unknown".
    if (!UUID.test(accountId)) return undefined;
    const rows = await guarded(() => this.db.select().from(accounts).where(eq(accounts.id, accountId)).limit(1));
    const row = rows[0];
    return row ? toAccount(row) : undefined;
  }

  async incrementThanks(accountId: string): Promise<number | undefined> {
    if (!UUID.test(accountId)) return undefined;
    // One statement, so two thanks at the same moment both count.
    const rows = await guarded(() =>
      this.db
        .update(accounts)
        .set({ thanksCount: sql`${accounts.thanksCount} + 1` })
        .where(eq(accounts.id, accountId))
        .returning({ thanksCount: accounts.thanksCount }),
    );
    return rows[0]?.thanksCount;
  }

  async setSuspended(accountId: string, suspended: boolean): Promise<boolean> {
    if (!UUID.test(accountId)) return false;
    const at = this.now().toISOString();
    const rows = await guarded(() =>
      this.db
        .update(accounts)
        .set({
          suspended,
          // Suspending an account that is already suspended keeps the first date.
          suspendedAt: suspended ? sql`coalesce(${accounts.suspendedAt}, ${at}::timestamptz)` : null,
        })
        .where(eq(accounts.id, accountId))
        .returning({ id: accounts.id }),
    );
    return rows.length > 0;
  }

  async delete(accountId: string): Promise<boolean> {
    if (!UUID.test(accountId)) return false;
    // One statement. The foreign keys take the rest with it: the account's blocks are deleted
    // (ON DELETE CASCADE) and its id is set to null in every report (ON DELETE SET NULL).
    const rows = await guarded(() =>
      this.db.delete(accounts).where(eq(accounts.id, accountId)).returning({ id: accounts.id }),
    );
    return rows.length > 0;
  }

  async listInactive(beforeDay: string, limit: number): Promise<string[]> {
    if (!DAY.test(beforeDay) || limit <= 0) return [];
    // The day of the last sign-in, or for an account that never signed in, the UTC day it was
    // created.
    const lastUsed = sql`coalesce(${accounts.lastSeenAt}, (${accounts.createdAt} AT TIME ZONE 'UTC')::date)`;
    const rows = await guarded(() =>
      this.db
        .select({ id: accounts.id })
        .from(accounts)
        .where(sql`${lastUsed} < ${beforeDay}::date`)
        .orderBy(asc(lastUsed), asc(accounts.id))
        .limit(limit),
    );
    return rows.map((row) => row.id);
  }

  async markSeen(accountId: string, day: string): Promise<void> {
    if (!UUID.test(accountId) || !DAY.test(day)) return;
    // The WHERE makes this a no-op when the day is already stored: one write per day at most.
    await guarded(() =>
      this.db
        .update(accounts)
        .set({ lastSeenAt: day })
        .where(and(eq(accounts.id, accountId), or(isNull(accounts.lastSeenAt), ne(accounts.lastSeenAt, day)))),
    );
  }
}
