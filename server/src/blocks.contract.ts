import { beforeEach, describe, expect, it } from "vitest";
import type { BlockStore } from "./blocks.js";

// The behaviour every BlockStore must have. The same tests run against the in-memory store and
// the PostgreSQL store (blocks.contract.test.ts).

export interface BlockStoreSetup {
  readonly store: BlockStore;
  /**
   * The same data, as a new server start would see it. In memory there is no restart, so this
   * gives the same store; for a database it is a new store on the same database.
   */
  reopen(): BlockStore;
  /** A new account id that the store accepts (a database needs the account to exist). */
  newAccount(): Promise<string>;
}

/** `setup` is called before every test and must start from an empty store. */
export function blockStoreContract(name: string, setup: () => Promise<BlockStoreSetup>): void {
  describe(`BlockStore contract: ${name}`, () => {
    let store: BlockStore;
    let reopen: () => BlockStore;
    let newAccount: () => Promise<string>;
    let ali: string;
    let sara: string;
    let omar: string;

    beforeEach(async () => {
      ({ store, reopen, newAccount } = await setup());
      ali = await newAccount();
      sara = await newAccount();
      omar = await newAccount();
    });

    it("nobody is blocked at first", async () => {
      await store.load(ali);
      await store.load(sara);
      expect(store.isBlocked(ali, sara)).toBe(false);
    });

    it("a block works in both directions, and for that pair only", async () => {
      await store.block(ali, sara);
      expect(store.isBlocked(ali, sara)).toBe(true);
      expect(store.isBlocked(sara, ali)).toBe(true);
      expect(store.isBlocked(ali, omar)).toBe(false);
      expect(store.isBlocked(sara, omar)).toBe(false);
    });

    it("counts at once, before the promise settles", async () => {
      const saving = store.block(ali, sara);
      expect(store.isBlocked(sara, ali)).toBe(true);
      await saving;
    });

    it("blocking twice, or blocking back, is harmless", async () => {
      await store.block(ali, sara);
      await store.block(ali, sara);
      await store.block(sara, ali);
      expect(store.isBlocked(ali, sara)).toBe(true);
    });

    it("loading again is harmless and keeps the blocks", async () => {
      await store.block(ali, sara);
      await store.load(ali);
      await store.load(ali);
      expect(store.isBlocked(ali, sara)).toBe(true);
    });

    it("after a restart, signing in either account brings the block back", async () => {
      await store.block(ali, sara);

      const fromBlocker = reopen();
      await fromBlocker.load(ali);
      expect(fromBlocker.isBlocked(ali, sara)).toBe(true);
      expect(fromBlocker.isBlocked(sara, ali)).toBe(true);

      // The blocked person signs in first: still blocked.
      const fromBlocked = reopen();
      await fromBlocked.load(sara);
      expect(fromBlocked.isBlocked(ali, sara)).toBe(true);
      expect(fromBlocked.isBlocked(omar, sara)).toBe(false);
    });

    describe("forgetAccount: the account is being deleted", () => {
      it("removes the blocks it made and the blocks made against it, and no others", async () => {
        await store.block(ali, sara);
        await store.block(omar, ali);
        await store.block(sara, omar);

        await store.forgetAccount(ali);

        expect(store.isBlocked(ali, sara)).toBe(false);
        expect(store.isBlocked(sara, ali)).toBe(false);
        expect(store.isBlocked(omar, ali)).toBe(false);
        expect(store.isBlocked(sara, omar)).toBe(true);
      });

      it("counts at once, before the promise settles", async () => {
        await store.block(ali, sara);
        const forgetting = store.forgetAccount(ali);
        expect(store.isBlocked(ali, sara)).toBe(false);
        await forgetting;
      });

      it("after a restart the blocks do not come back, whoever signs in", async () => {
        await store.block(ali, sara);
        await store.block(omar, ali);
        await store.block(sara, omar);
        await store.forgetAccount(ali);

        const restarted = reopen();
        await restarted.load(ali);
        await restarted.load(sara);
        await restarted.load(omar);
        expect(restarted.isBlocked(ali, sara)).toBe(false);
        expect(restarted.isBlocked(omar, ali)).toBe(false);
        expect(restarted.isBlocked(sara, omar)).toBe(true);
      });

      it("is harmless twice, for an account without blocks, and for a value that is not an id", async () => {
        await store.block(sara, omar);
        await store.forgetAccount(ali);
        await store.forgetAccount(ali);
        await store.forgetAccount("nobody");
        expect(store.isBlocked(sara, omar)).toBe(true);
      });

      it("a block made afterwards counts again", async () => {
        await store.block(ali, sara);
        await store.forgetAccount(ali);
        await store.block(sara, omar);
        expect(store.isBlocked(omar, sara)).toBe(true);
        expect(store.isBlocked(ali, sara)).toBe(false);
      });
    });

    it("loading one account does not bring in blocks between others", async () => {
      await store.block(sara, omar);
      const restarted = reopen();
      await restarted.load(ali);
      await restarted.load(sara);
      expect(restarted.isBlocked(ali, sara)).toBe(false);
      expect(restarted.isBlocked(sara, omar)).toBe(true);
    });
  });
}
