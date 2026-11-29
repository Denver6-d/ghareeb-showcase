import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAccount, InMemoryAccountStore } from "./accounts.js";
import { InMemoryBlockStore } from "./blocks.js";
import { blockStoreContract } from "./blocks.contract.js";
import { PgAccountStore } from "./db/account-store.js";
import { PgBlockStore } from "./db/block-store.js";
import type { Database } from "./db/client.js";
import { StoreUnavailableError } from "./db/errors.js";
import { createTestDatabase, TEST_DATABASE_TIMEOUT_MS, type TestDatabase } from "./db/testing.js";

// The same contract for every implementation of BlockStore. PostgreSQL here is PGlite: an
// in-memory database inside the test process, with the real migrations applied.

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
}, TEST_DATABASE_TIMEOUT_MS);
afterAll(async () => {
  await database.close();
});

blockStoreContract("in memory", async () => {
  const store = new InMemoryBlockStore();
  return { store, reopen: () => store, newAccount: async () => randomUUID() };
});

blockStoreContract("PostgreSQL", async () => {
  await database.reset();
  const accounts = new PgAccountStore(database.db);
  return {
    store: new PgBlockStore(database.db),
    reopen: () => new PgBlockStore(database.db),
    newAccount: async () => (await createAccount(accounts)).accountId,
  };
});

describe("PgBlockStore: what is in the table", () => {
  let ali: string;
  let sara: string;

  const rows = async <T>(sql: string, params: unknown[] = []): Promise<T[]> =>
    (await database.client.query<T>(sql, params)).rows;

  beforeEach(async () => {
    await database.reset();
    const accounts = new PgAccountStore(database.db);
    ali = (await createAccount(accounts)).accountId;
    sara = (await createAccount(accounts)).accountId;
  });

  it("stores one row per direction, with the time, and never two for the same block", async () => {
    const store = new PgBlockStore(database.db, () => new Date("2026-11-28T12:00:00.000Z"));
    await store.block(ali, sara);
    await store.block(ali, sara);
    expect(
      await rows("SELECT blocker_id, blocked_id, created_at::text AS created_at FROM blocks"),
    ).toEqual([{ blocker_id: ali, blocked_id: sara, created_at: "2026-11-28 12:00:00+00" }]);

    await store.block(sara, ali);
    expect(await rows("SELECT count(*)::int AS count FROM blocks")).toEqual([{ count: 2 }]);
  });

  it("before an account signs in, a new server start does not know its blocks", async () => {
    await new PgBlockStore(database.db).block(ali, sara);
    const restarted = new PgBlockStore(database.db);
    expect(restarted.isBlocked(ali, sara)).toBe(false);
    await restarted.load(sara);
    expect(restarted.isBlocked(ali, sara)).toBe(true);
  });

  // load(accountId) must read the rows where the account is the blocker AND the rows where it is
  // the blocked one, so a pair is never matched whoever signs in first after a restart.
  it("load(blocker) alone brings the block back: the rows where the account is blocker_id", async () => {
    await new PgBlockStore(database.db).block(ali, sara);
    expect(await rows("SELECT count(*)::int AS count FROM blocks WHERE blocker_id = $1", [ali])).toEqual([
      { count: 1 },
    ]);
    const restarted = new PgBlockStore(database.db);
    await restarted.load(ali);
    expect(restarted.isBlocked(ali, sara)).toBe(true);
    expect(restarted.isBlocked(sara, ali)).toBe(true);
  });

  it("load(blocked) alone brings the block back: the rows where the account is blocked_id", async () => {
    await new PgBlockStore(database.db).block(ali, sara);
    const restarted = new PgBlockStore(database.db);
    await restarted.load(sara);
    expect(restarted.isBlocked(ali, sara)).toBe(true);
    expect(restarted.isBlocked(sara, ali)).toBe(true);
  });

  it("ignores ids that are not account ids, without asking the database", async () => {
    const store = new PgBlockStore(database.db);
    await store.load("nobody");
    await store.block("nobody", ali);
    await store.block(ali, ali);
    expect(await rows("SELECT count(*)::int AS count FROM blocks")).toEqual([{ count: 0 }]);
  });
});

describe("PgBlockStore: failures carry a code and nothing else", () => {
  const down = new Proxy(
    {},
    {
      get: () => () => {
        throw Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432 password "hunter2"'), {
          code: "ECONNREFUSED",
        });
      },
    },
  ) as unknown as Database;

  it("load and block reject with the code only", async () => {
    const store = new PgBlockStore(down);
    const [ali, sara] = [randomUUID(), randomUUID()];
    for (const call of [() => store.load(ali), () => store.block(ali, sara)]) {
      let thrown: unknown;
      try {
        await call();
      } catch (err) {
        thrown = err;
      }
      expect(thrown).toBeInstanceOf(StoreUnavailableError);
      expect((thrown as StoreUnavailableError).code).toBe("ECONNREFUSED");
      expect(String(thrown)).not.toContain("hunter2");
    }
  });

  it("a block that could not be saved still holds in this server", async () => {
    const store = new PgBlockStore(down);
    const [ali, sara] = [randomUUID(), randomUUID()];
    await expect(store.block(ali, sara)).rejects.toBeInstanceOf(StoreUnavailableError);
    expect(store.isBlocked(sara, ali)).toBe(true);
  });
});

describe("InMemoryBlockStore with the in-memory account store", () => {
  it("needs no account to exist", async () => {
    const accounts = new InMemoryAccountStore();
    const store = new InMemoryBlockStore();
    const { accountId } = await createAccount(accounts);
    await store.block(accountId, "anyone");
    expect(store.isBlocked("anyone", accountId)).toBe(true);
  });
});
