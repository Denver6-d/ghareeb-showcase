import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  authenticate,
  createAccount,
  hashToken,
  inactiveBeforeDay,
  utcDay,
  type Account,
  type AccountStore,
} from "./accounts.js";

// The behaviour every AccountStore must have. The same tests run against the in-memory store
// and the PostgreSQL store (accounts.contract.test.ts), which is what makes the in-memory one
// a trustworthy stand-in for the database in every other test.

function newAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: randomUUID(),
    tokenHash: hashToken(randomUUID()),
    createdAt: new Date("2026-11-28T10:15:30.123Z"),
    thanksCount: 0,
    suspended: false,
    ...overrides,
  };
}

/**
 * Declares the contract tests for one implementation. `makeStore` is called before every test
 * and must return an empty store.
 */
export function accountStoreContract(name: string, makeStore: () => Promise<AccountStore> | AccountStore): void {
  describe(`AccountStore contract: ${name}`, () => {
    let store: AccountStore;

    beforeEach(async () => {
      store = await makeStore();
    });

    describe("insert and find", () => {
      it("finds an inserted account by its token hash and by its id, exactly as inserted", async () => {
        const account = newAccount();
        await store.insert(account);
        expect(await store.findByTokenHash(account.tokenHash)).toEqual(account);
        expect(await store.findById(account.id)).toEqual(account);
      });

      it("keeps the creation time to the millisecond", async () => {
        const account = newAccount({ createdAt: new Date("2025-01-02T03:04:05.678Z") });
        await store.insert(account);
        expect((await store.findById(account.id))?.createdAt.toISOString()).toBe("2025-01-02T03:04:05.678Z");
      });

      it("keeps accounts apart", async () => {
        const first = newAccount();
        const second = newAccount({ thanksCount: 7, suspended: true });
        await store.insert(first);
        await store.insert(second);
        expect(await store.findByTokenHash(first.tokenHash)).toEqual(first);
        expect(await store.findByTokenHash(second.tokenHash)).toEqual(second);
        expect((await store.findById(second.id))?.thanksCount).toBe(7);
        expect((await store.findById(second.id))?.suspended).toBe(true);
      });

      it("returns undefined for an unknown token hash or id", async () => {
        await store.insert(newAccount());
        expect(await store.findByTokenHash(hashToken("another token"))).toBeUndefined();
        expect(await store.findById(randomUUID())).toBeUndefined();
      });

      it("returns undefined, without failing, for a value that is not a hash or not an id", async () => {
        await store.insert(newAccount());
        expect(await store.findByTokenHash("")).toBeUndefined();
        expect(await store.findByTokenHash("not-a-hash")).toBeUndefined();
        expect(await store.findById("nobody")).toBeUndefined();
        expect(await store.findById("")).toBeUndefined();
        expect(await store.findById("'; DROP TABLE accounts; --")).toBeUndefined();
      });
    });

    describe("createAccount and authenticate", () => {
      it("a new account signs in with its token, and only with its token", async () => {
        const { accountId, token } = await createAccount(store);
        const account = await authenticate(store, token);
        expect(account?.id).toBe(accountId);
        expect(account?.thanksCount).toBe(0);
        expect(account?.suspended).toBe(false);
        expect(account?.tokenHash).toBe(hashToken(token));
        expect(account?.createdAt).toBeInstanceOf(Date);

        expect(await authenticate(store, `${token}x`)).toBeUndefined();
        expect(await authenticate(store, "")).toBeUndefined();
        // The hash is not a password: presenting it does not sign in.
        expect(await authenticate(store, hashToken(token))).toBeUndefined();
      });

      it("never returns the token itself", async () => {
        const { accountId, token } = await createAccount(store);
        expect(JSON.stringify(await store.findById(accountId))).not.toContain(token);
      });
    });

    describe("thanks", () => {
      it("starts at 0 and counts each thank", async () => {
        const account = newAccount();
        await store.insert(account);
        expect(await store.incrementThanks(account.id)).toBe(1);
        expect(await store.incrementThanks(account.id)).toBe(2);
        expect((await store.findById(account.id))?.thanksCount).toBe(2);
        expect((await store.findByTokenHash(account.tokenHash))?.thanksCount).toBe(2);
      });

      it("counts thanks that arrive at the same time: none is lost", async () => {
        const account = newAccount();
        await store.insert(account);
        const counts = await Promise.all(Array.from({ length: 20 }, () => store.incrementThanks(account.id)));
        expect([...counts].sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
        expect((await store.findById(account.id))?.thanksCount).toBe(20);
      });

      it("only changes the thanked account", async () => {
        const thanked = newAccount();
        const other = newAccount();
        await store.insert(thanked);
        await store.insert(other);
        await store.incrementThanks(thanked.id);
        expect((await store.findById(other.id))?.thanksCount).toBe(0);
      });

      it("returns undefined for an unknown account", async () => {
        expect(await store.incrementThanks(randomUUID())).toBeUndefined();
        expect(await store.incrementThanks("nobody")).toBeUndefined();
      });
    });

    describe("suspension", () => {
      it("suspends and lifts the suspension, and says so at the next sign-in", async () => {
        const { accountId, token } = await createAccount(store);
        expect(await store.setSuspended(accountId, true)).toBe(true);
        expect((await authenticate(store, token))?.suspended).toBe(true);
        expect((await store.findById(accountId))?.suspended).toBe(true);

        expect(await store.setSuspended(accountId, false)).toBe(true);
        expect((await authenticate(store, token))?.suspended).toBe(false);
      });

      it("suspending twice, or lifting twice, is harmless", async () => {
        const account = newAccount();
        await store.insert(account);
        expect(await store.setSuspended(account.id, true)).toBe(true);
        expect(await store.setSuspended(account.id, true)).toBe(true);
        expect((await store.findById(account.id))?.suspended).toBe(true);
        expect(await store.setSuspended(account.id, false)).toBe(true);
        expect(await store.setSuspended(account.id, false)).toBe(true);
        expect((await store.findById(account.id))?.suspended).toBe(false);
      });

      it("keeps the thanks count of a suspended account", async () => {
        const account = newAccount({ thanksCount: 3 });
        await store.insert(account);
        await store.setSuspended(account.id, true);
        expect((await store.findById(account.id))?.thanksCount).toBe(3);
        expect(await store.incrementThanks(account.id)).toBe(4);
        expect((await store.findById(account.id))?.suspended).toBe(true);
      });

      it("returns false for an unknown account", async () => {
        expect(await store.setSuspended(randomUUID(), true)).toBe(false);
        expect(await store.setSuspended("nobody", false)).toBe(false);
      });
    });

    describe("delete", () => {
      it("removes the account: its id and its token are unknown from then on", async () => {
        const { accountId, token } = await createAccount(store);
        expect(await authenticate(store, token)).toBeDefined();

        expect(await store.delete(accountId)).toBe(true);

        expect(await store.findById(accountId)).toBeUndefined();
        expect(await store.findByTokenHash(hashToken(token))).toBeUndefined();
        expect(await authenticate(store, token)).toBeUndefined();
      });

      it("every later call treats it as an unknown account", async () => {
        const account = newAccount({ thanksCount: 5, suspended: true });
        await store.insert(account);
        await store.delete(account.id);

        expect(await store.delete(account.id)).toBe(false);
        expect(await store.incrementThanks(account.id)).toBeUndefined();
        expect(await store.setSuspended(account.id, false)).toBe(false);
        await store.markSeen(account.id, "2026-11-30");
        expect(await store.findById(account.id)).toBeUndefined();
      });

      it("leaves every other account exactly as it was", async () => {
        const kept = newAccount({ thanksCount: 2, lastSeenAt: "2026-11-29" });
        const gone = newAccount();
        await store.insert(kept);
        await store.insert(gone);
        await store.delete(gone.id);
        expect(await store.findById(kept.id)).toEqual(kept);
        expect(await store.findByTokenHash(kept.tokenHash)).toEqual(kept);
      });

      it("returns false, without failing, for an unknown account or a value that is not an id", async () => {
        await store.insert(newAccount());
        expect(await store.delete(randomUUID())).toBe(false);
        expect(await store.delete("nobody")).toBe(false);
        expect(await store.delete("")).toBe(false);
      });

      it("a new account can be created afterwards, and it is a different one", async () => {
        const first = await createAccount(store);
        await store.delete(first.accountId);
        const second = await createAccount(store);
        expect(second.accountId).not.toBe(first.accountId);
        expect((await authenticate(store, second.token))?.id).toBe(second.accountId);
        expect(await authenticate(store, first.token)).toBeUndefined();
      });
    });

    describe("listInactive: accounts not signed in to since before a day", () => {
      const seen = (lastSeenAt: string | undefined, createdAt = "2024-01-01T00:00:00.000Z"): Account =>
        newAccount(lastSeenAt === undefined ? { createdAt: new Date(createdAt) } : { createdAt: new Date(createdAt), lastSeenAt });

      it("lists accounts last seen before the day, and not the ones seen on it or after", async () => {
        const dayBefore = seen("2025-11-29");
        const onTheDay = seen("2025-11-30");
        const later = seen("2026-11-30");
        const longAgo = seen("2024-02-10");
        for (const account of [dayBefore, onTheDay, later, longAgo]) await store.insert(account);

        // The longest-unused first.
        expect(await store.listInactive("2025-11-30", 10)).toEqual([longAgo.id, dayBefore.id]);
        expect(await store.listInactive("2025-12-01", 10)).toEqual([longAgo.id, dayBefore.id, onTheDay.id]);
        expect(await store.listInactive("2024-02-10", 10)).toEqual([]);
      });

      it("an account that never signed in counts by the day it was created, in UTC", async () => {
        const oldNeverSeen = seen(undefined, "2025-11-29T23:59:59.999Z");
        const createdOnTheDay = seen(undefined, "2025-11-30T00:00:00.000Z");
        // 2025-11-30 01:30 in Baghdad is still 2025-11-29 in UTC.
        const lateEvening = seen(undefined, "2025-11-30T01:30:00+03:00");
        const fresh = seen(undefined, "2026-11-30T02:00:00.000Z");
        for (const account of [oldNeverSeen, createdOnTheDay, lateEvening, fresh]) await store.insert(account);

        const listed = await store.listInactive("2025-11-30", 10);
        expect([...listed].sort()).toEqual([oldNeverSeen.id, lateEvening.id].sort());
      });

      it("the last sign-in decides, not the creation date", async () => {
        const oldButUsed = seen("2026-11-01", "2023-05-05T00:00:00.000Z");
        await store.insert(oldButUsed);
        expect(await store.listInactive("2025-11-30", 10)).toEqual([]);

        // It signs in today: markSeen moves it out of any list for a year.
        const unused = seen("2025-01-01");
        await store.insert(unused);
        expect(await store.listInactive("2025-11-30", 10)).toEqual([unused.id]);
        await store.markSeen(unused.id, "2026-11-30");
        expect(await store.listInactive("2025-11-30", 10)).toEqual([]);
      });

      it("returns at most `limit` ids, oldest first, and the rest on the next call after they are deleted", async () => {
        const accounts = [seen("2024-03-03"), seen("2024-01-01"), seen("2024-02-02")];
        for (const account of accounts) await store.insert(account);
        const [march, january, february] = accounts.map((account) => account.id);

        expect(await store.listInactive("2025-01-01", 2)).toEqual([january, february]);
        expect(await store.listInactive("2025-01-01", 0)).toEqual([]);
        await store.delete(january as string);
        await store.delete(february as string);
        expect(await store.listInactive("2025-01-01", 2)).toEqual([march]);
      });

      it("suspended accounts and accounts with thanks are listed like any other", async () => {
        const suspended = newAccount({ suspended: true, thanksCount: 9, lastSeenAt: "2024-06-01" });
        await store.insert(suspended);
        expect(await store.listInactive("2025-11-30", 10)).toEqual([suspended.id]);
      });

      it("returns nothing, without failing, for a value that is not a day", async () => {
        await store.insert(seen("2020-01-01"));
        expect(await store.listInactive("not-a-day", 10)).toEqual([]);
        expect(await store.listInactive("", 10)).toEqual([]);
      });

      it("inactiveBeforeDay: calendar months back in UTC, the last day when the month is shorter", () => {
        const at = (iso: string): Date => new Date(iso);
        expect(inactiveBeforeDay(at("2026-11-30T03:00:00.000Z"), 12)).toBe("2025-11-30");
        expect(inactiveBeforeDay(at("2026-11-30T03:00:00.000Z"), 1)).toBe("2026-10-30");
        expect(inactiveBeforeDay(at("2026-03-31T12:00:00.000Z"), 1)).toBe("2026-02-28");
        expect(inactiveBeforeDay(at("2028-02-29T12:00:00.000Z"), 12)).toBe("2027-02-28");
        expect(inactiveBeforeDay(at("2028-03-31T12:00:00.000Z"), 1)).toBe("2028-02-29");
        expect(inactiveBeforeDay(at("2026-01-15T00:00:00.000Z"), 3)).toBe("2025-10-15");
        expect(inactiveBeforeDay(at("2026-01-31T23:59:59.999Z"), 14)).toBe("2024-11-30");
        // The UTC date counts, whatever the server's own time zone.
        expect(inactiveBeforeDay(at("2026-12-01T01:30:00+03:00"), 12)).toBe("2025-11-30");
      });
    });

    describe("last seen: a day, never a time", () => {
      it("is not set for a new account", async () => {
        const account = newAccount();
        await store.insert(account);
        expect((await store.findById(account.id))?.lastSeenAt).toBeUndefined();
      });

      it("records the day of a sign-in, and moves on to a later day", async () => {
        const account = newAccount();
        await store.insert(account);
        await store.markSeen(account.id, "2026-11-28");
        expect((await store.findById(account.id))?.lastSeenAt).toBe("2026-11-28");
        expect((await store.findByTokenHash(account.tokenHash))?.lastSeenAt).toBe("2026-11-28");

        await store.markSeen(account.id, "2026-11-28");
        expect((await store.findById(account.id))?.lastSeenAt).toBe("2026-11-28");

        await store.markSeen(account.id, "2026-11-29");
        expect((await store.findById(account.id))?.lastSeenAt).toBe("2026-11-29");
      });

      it("changes nothing else, and only the account that signed in", async () => {
        const seen = newAccount({ thanksCount: 2, suspended: true });
        const other = newAccount();
        await store.insert(seen);
        await store.insert(other);
        await store.markSeen(seen.id, "2026-11-28");
        expect(await store.findById(seen.id)).toEqual({ ...seen, lastSeenAt: "2026-11-28" });
        expect(await store.findById(other.id)).toEqual(other);
      });

      it("does nothing for an unknown account", async () => {
        await store.markSeen(randomUUID(), "2026-11-28");
        await store.markSeen("nobody", "2026-11-28");
      });

      it("utcDay gives the date with no time, in UTC", () => {
        expect(utcDay(new Date("2026-11-28T23:59:59.999Z"))).toBe("2026-11-28");
        expect(utcDay(new Date("2026-11-29T00:00:00.000Z"))).toBe("2026-11-29");
        expect(utcDay(new Date("2026-11-28T23:30:00+03:00"))).toBe("2026-11-28");
        expect(utcDay(new Date("2026-11-29T01:30:00+03:00"))).toBe("2026-11-28");
      });
    });
  });
}
