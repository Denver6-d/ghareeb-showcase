import type { ErrorCode, Gender, Kind, Role } from "./protocol.js";

export interface QueueEntry {
  readonly accountId: string;
  readonly kind: Kind;
  /** null for boredom, which has no roles. */
  readonly role: Role | null;
  readonly gender: Gender;
  readonly sameGenderOnly: boolean;
}

/** The two roles of each kind. Boredom has none. */
export const ROLES_BY_KIND: Record<Kind, readonly Role[]> = {
  venting: ["listener", "venter"],
  opinion: ["giver", "seeker"],
  advice: ["giver", "seeker"],
  boredom: [],
};

/** Extra veto on a pair, on top of the built-in rules. Blocking will plug in here. */
export type CanMatch = (a: QueueEntry, b: QueueEntry) => boolean;

export const allowAllMatches: CanMatch = () => true;

/** Returns an error code if the join request is not valid, otherwise null. */
export function validateJoin(entry: Omit<QueueEntry, "accountId">): ErrorCode | null {
  const roles = ROLES_BY_KIND[entry.kind];
  if (roles.length === 0) {
    if (entry.role !== null) return "invalid_role";
  } else if (entry.role === null || !roles.includes(entry.role)) {
    return "invalid_role";
  }
  if (entry.sameGenderOnly && entry.gender === "unspecified") return "gender_required";
  return null;
}

export function rolesComplement(a: QueueEntry, b: QueueEntry): boolean {
  if (a.kind !== b.kind) return false;
  if (ROLES_BY_KIND[a.kind].length === 0) return true;
  return a.role !== null && b.role !== null && a.role !== b.role;
}

/** If either side asks for same gender only, both must have the same specified gender. */
export function gendersCompatible(a: QueueEntry, b: QueueEntry): boolean {
  if (!a.sameGenderOnly && !b.sameGenderOnly) return true;
  return a.gender !== "unspecified" && a.gender === b.gender;
}

export function isCompatible(a: QueueEntry, b: QueueEntry, canMatch: CanMatch): boolean {
  return (
    a.accountId !== b.accountId &&
    rolesComplement(a, b) &&
    gendersCompatible(a, b) &&
    canMatch(a, b)
  );
}

/** Waiting entries, oldest first. At most one entry per account. */
export class MatchQueue {
  private readonly canMatch: CanMatch;
  private readonly waiting: QueueEntry[] = [];

  constructor(canMatch: CanMatch = allowAllMatches) {
    this.canMatch = canMatch;
  }

  has(accountId: string): boolean {
    return this.waiting.some((e) => e.accountId === accountId);
  }

  get size(): number {
    return this.waiting.length;
  }

  /**
   * Tries to pair the entry with the oldest compatible waiting entry.
   * On a match, the partner is removed from the queue and returned.
   * Otherwise the entry starts waiting and null is returned.
   * Throws if the account is already waiting.
   */
  add(entry: QueueEntry): QueueEntry | null {
    if (this.has(entry.accountId)) throw new Error("account is already in the queue");
    const index = this.waiting.findIndex((other) => isCompatible(entry, other, this.canMatch));
    if (index === -1) {
      this.waiting.push(entry);
      return null;
    }
    const [partner] = this.waiting.splice(index, 1);
    return partner ?? null;
  }

  /** Returns true if the account was waiting. */
  remove(accountId: string): boolean {
    const index = this.waiting.findIndex((e) => e.accountId === accountId);
    if (index === -1) return false;
    this.waiting.splice(index, 1);
    return true;
  }
}
