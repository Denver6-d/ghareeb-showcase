import { eq, or } from "drizzle-orm";
import { InMemoryBlockStore, type BlockStore } from "../blocks.js";
import type { Database } from "./client.js";
import { guarded } from "./errors.js";
import { blocks } from "./schema.js";

// Blocks in PostgreSQL, with an in-memory copy for matching (see src/blocks.ts). It behaves
// like InMemoryBlockStore: both pass the tests in src/blocks.contract.ts.
//
// The copy is only filled for accounts that signed in since the server started (load), plus the
// blocks made since. Two accounts can only be matched after both signed in, so for every pair
// matching asks about, the copy holds every block between them.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PgBlockStore implements BlockStore {
  private readonly db: Database;
  private readonly now: () => Date;
  private readonly memory = new InMemoryBlockStore();

  /** `now` is the clock used for created_at. Tests pass their own. */
  constructor(db: Database, now: () => Date = () => new Date()) {
    this.db = db;
    this.now = now;
  }

  async load(accountId: string): Promise<void> {
    if (!UUID.test(accountId)) return;
    const rows = await guarded(() =>
      this.db
        .select({ blockerId: blocks.blockerId, blockedId: blocks.blockedId })
        .from(blocks)
        .where(or(eq(blocks.blockerId, accountId), eq(blocks.blockedId, accountId))),
    );
    for (const row of rows) this.memory.remember(row.blockerId, row.blockedId);
  }

  async block(blocker: string, blocked: string): Promise<void> {
    // In memory first: the block holds in this server at once, even if saving it fails below.
    this.memory.remember(blocker, blocked);
    if (!UUID.test(blocker) || !UUID.test(blocked) || blocker === blocked) return;
    const createdAt = this.now();
    await guarded(() =>
      this.db.insert(blocks).values({ blockerId: blocker, blockedId: blocked, createdAt }).onConflictDoNothing(),
    );
  }

  isBlocked(a: string, b: string): boolean {
    return this.memory.isBlocked(a, b);
  }

  async forgetAccount(accountId: string): Promise<void> {
    this.memory.forget(accountId);
    if (!UUID.test(accountId)) return;
    // The foreign keys delete these rows by themselves when the account row goes (ON DELETE
    // CASCADE). Done here too, so the stores can be called in any order.
    await guarded(() =>
      this.db.delete(blocks).where(or(eq(blocks.blockerId, accountId), eq(blocks.blockedId, accountId))),
    );
  }
}
