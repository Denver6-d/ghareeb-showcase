// Blocks between accounts. A blocked pair is never matched again, whoever blocked whom.
//
// Matching asks isBlocked for every candidate pair, so that question is answered from memory,
// synchronously. A store backed by a database (PgBlockStore, src/db/block-store.ts) keeps an
// in-memory copy: it reads an account's blocks when the account signs in (load), before it can
// join the queue, and adds every new block to the copy at once.
//
// Both implementations pass the same contract tests (blocks.contract.ts).

export interface BlockStore {
  /**
   * Reads every block involving this account, in either direction, into memory. Called at
   * sign-in. Harmless to call again. May reject when the storage is unreachable.
   */
  load(accountId: string): Promise<void>;
  /**
   * Records that `blocker` blocked `blocked`. Blocking twice is harmless. The block counts for
   * isBlocked at once, even if saving it fails; a failure to save is reported by rejecting.
   */
  block(blocker: string, blocked: string): Promise<void>;
  /** True if either account blocked the other. Answered from memory, for loaded accounts. */
  isBlocked(a: string, b: string): boolean;
  /**
   * The account is being deleted: removes every block it made and every block made against it.
   * Gone from memory at once, even if the storage cannot be reached; that failure is reported
   * by rejecting. Harmless to call again.
   */
  forgetAccount(accountId: string): Promise<void>;
}

export class InMemoryBlockStore implements BlockStore {
  /** blocker -> the accounts they blocked. */
  private readonly blocked = new Map<string, Set<string>>();

  async load(): Promise<void> {
    // Everything is in memory already.
  }

  block(blocker: string, blocked: string): Promise<void> {
    // Recorded before returning, so callers that do not wait see it at once.
    this.remember(blocker, blocked);
    return Promise.resolve();
  }

  isBlocked(a: string, b: string): boolean {
    return (this.blocked.get(a)?.has(b) ?? false) || (this.blocked.get(b)?.has(a) ?? false);
  }

  forgetAccount(accountId: string): Promise<void> {
    this.forget(accountId);
    return Promise.resolve();
  }

  /** Removes an account's blocks, in both directions, from memory only. */
  forget(accountId: string): void {
    this.blocked.delete(accountId);
    for (const [blocker, set] of [...this.blocked]) {
      set.delete(accountId);
      if (set.size === 0) this.blocked.delete(blocker);
    }
  }

  /** Adds a block to memory only. PgBlockStore uses this as its in-memory copy. */
  remember(blocker: string, blocked: string): void {
    const set = this.blocked.get(blocker) ?? new Set<string>();
    set.add(blocked);
    this.blocked.set(blocker, set);
  }
}
