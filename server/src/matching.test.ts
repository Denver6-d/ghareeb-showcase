import { describe, expect, it } from "vitest";
import {
  gendersCompatible,
  isCompatible,
  MatchQueue,
  allowAllMatches,
  rolesComplement,
  validateJoin,
  type QueueEntry,
} from "./matching.js";

function entry(accountId: string, overrides: Partial<QueueEntry> = {}): QueueEntry {
  return {
    accountId,
    kind: "venting",
    role: "listener",
    gender: "unspecified",
    sameGenderOnly: false,
    ...overrides,
  };
}

describe("complementary roles", () => {
  it("pairs a listener with a venter", () => {
    expect(rolesComplement(entry("a", { role: "listener" }), entry("b", { role: "venter" }))).toBe(true);
  });

  it("does not pair two people with the same role", () => {
    expect(rolesComplement(entry("a", { role: "listener" }), entry("b", { role: "listener" }))).toBe(false);
    expect(rolesComplement(entry("a", { role: "venter" }), entry("b", { role: "venter" }))).toBe(false);
  });

  it("pairs giver with seeker for opinion and for advice", () => {
    for (const kind of ["opinion", "advice"] as const) {
      const giver = entry("a", { kind, role: "giver" });
      const seeker = entry("b", { kind, role: "seeker" });
      expect(rolesComplement(giver, seeker)).toBe(true);
      expect(rolesComplement(giver, entry("c", { kind, role: "giver" }))).toBe(false);
    }
  });

  it("never pairs different kinds, even with complementary role names", () => {
    const opinionGiver = entry("a", { kind: "opinion", role: "giver" });
    const adviceSeeker = entry("b", { kind: "advice", role: "seeker" });
    expect(rolesComplement(opinionGiver, adviceSeeker)).toBe(false);
  });

  it("the queue leaves same-role people waiting", () => {
    const queue = new MatchQueue();
    expect(queue.add(entry("a", { role: "venter" }))).toBeNull();
    expect(queue.add(entry("b", { role: "venter" }))).toBeNull();
    expect(queue.size).toBe(2);
    expect(queue.add(entry("c", { role: "listener" }))?.accountId).toBe("a");
    expect(queue.size).toBe(1);
  });
});

describe("boredom pairing", () => {
  it("pairs any two people, with no roles", () => {
    const queue = new MatchQueue();
    expect(queue.add(entry("a", { kind: "boredom", role: null }))).toBeNull();
    expect(queue.add(entry("b", { kind: "boredom", role: null }))?.accountId).toBe("a");
    expect(queue.size).toBe(0);
  });

  it("does not pair boredom with another kind", () => {
    const queue = new MatchQueue();
    queue.add(entry("a", { kind: "boredom", role: null }));
    expect(queue.add(entry("b", { kind: "venting", role: "venter" }))).toBeNull();
  });
});

describe("validateJoin", () => {
  it("accepts the right roles for each kind", () => {
    expect(validateJoin(entry("a", { kind: "venting", role: "listener" }))).toBeNull();
    expect(validateJoin(entry("a", { kind: "venting", role: "venter" }))).toBeNull();
    expect(validateJoin(entry("a", { kind: "opinion", role: "giver" }))).toBeNull();
    expect(validateJoin(entry("a", { kind: "advice", role: "seeker" }))).toBeNull();
    expect(validateJoin(entry("a", { kind: "boredom", role: null }))).toBeNull();
  });

  it("rejects a role that does not belong to the kind", () => {
    expect(validateJoin(entry("a", { kind: "venting", role: "giver" }))).toBe("invalid_role");
    expect(validateJoin(entry("a", { kind: "opinion", role: "listener" }))).toBe("invalid_role");
    expect(validateJoin(entry("a", { kind: "advice", role: null }))).toBe("invalid_role");
    expect(validateJoin(entry("a", { kind: "boredom", role: "giver" }))).toBe("invalid_role");
  });

  it("rejects sameGenderOnly with an unspecified gender", () => {
    expect(validateJoin(entry("a", { gender: "unspecified", sameGenderOnly: true }))).toBe("gender_required");
    expect(validateJoin(entry("a", { gender: "female", sameGenderOnly: true }))).toBeNull();
  });
});

describe("sameGenderOnly", () => {
  it("is ignored when neither side asks for it", () => {
    expect(gendersCompatible(entry("a", { gender: "male" }), entry("b", { gender: "female" }))).toBe(true);
    expect(gendersCompatible(entry("a"), entry("b", { gender: "female" }))).toBe(true);
  });

  it("requires the same specified gender when both ask for it", () => {
    const a = entry("a", { gender: "female", sameGenderOnly: true });
    expect(gendersCompatible(a, entry("b", { gender: "female", sameGenderOnly: true }))).toBe(true);
    expect(gendersCompatible(a, entry("b", { gender: "male", sameGenderOnly: true }))).toBe(false);
  });

  it("respects the constraint when only one side asks for it, in either order", () => {
    const strict = entry("a", { gender: "male", sameGenderOnly: true });
    const sameOpen = entry("b", { gender: "male" });
    const otherOpen = entry("c", { gender: "female" });
    const unspecifiedOpen = entry("d", { gender: "unspecified" });
    expect(gendersCompatible(strict, sameOpen)).toBe(true);
    expect(gendersCompatible(sameOpen, strict)).toBe(true);
    expect(gendersCompatible(strict, otherOpen)).toBe(false);
    expect(gendersCompatible(otherOpen, strict)).toBe(false);
    expect(gendersCompatible(strict, unspecifiedOpen)).toBe(false);
    expect(gendersCompatible(unspecifiedOpen, strict)).toBe(false);
  });

  it("the queue skips an incompatible gender and takes the next compatible person", () => {
    const queue = new MatchQueue();
    queue.add(entry("m", { role: "venter", gender: "male" }));
    queue.add(entry("f", { role: "venter", gender: "female" }));
    const partner = queue.add(entry("x", { role: "listener", gender: "female", sameGenderOnly: true }));
    expect(partner?.accountId).toBe("f");
    expect(queue.has("m")).toBe(true);
  });

  it("a waiting person's constraint blocks a newcomer of another gender", () => {
    const queue = new MatchQueue();
    queue.add(entry("f", { role: "venter", gender: "female", sameGenderOnly: true }));
    expect(queue.add(entry("m", { role: "listener", gender: "male" }))).toBeNull();
    expect(queue.size).toBe(2);
  });
});

describe("no self-match", () => {
  it("isCompatible is false for the same account", () => {
    const a = entry("same", { role: "listener" });
    const b = entry("same", { role: "venter" });
    expect(isCompatible(a, b, allowAllMatches)).toBe(false);
  });

  it("the queue refuses a second entry for the same account", () => {
    const queue = new MatchQueue();
    queue.add(entry("a", { kind: "boredom", role: null }));
    expect(() => queue.add(entry("a", { kind: "boredom", role: null }))).toThrow();
    expect(queue.size).toBe(1);
  });
});

describe("oldest first", () => {
  it("matches the person who has waited longest", () => {
    const queue = new MatchQueue();
    queue.add(entry("first", { role: "venter" }));
    queue.add(entry("second", { role: "venter" }));
    queue.add(entry("third", { role: "venter" }));
    expect(queue.add(entry("l1", { role: "listener" }))?.accountId).toBe("first");
    expect(queue.add(entry("l2", { role: "listener" }))?.accountId).toBe("second");
    expect(queue.add(entry("l3", { role: "listener" }))?.accountId).toBe("third");
    expect(queue.size).toBe(0);
  });
});

describe("queue housekeeping", () => {
  it("remove takes the entry out so it can no longer be matched", () => {
    const queue = new MatchQueue();
    queue.add(entry("a", { role: "venter" }));
    expect(queue.remove("a")).toBe(true);
    expect(queue.remove("a")).toBe(false);
    expect(queue.add(entry("b", { role: "listener" }))).toBeNull();
  });

  it("the canMatch hook can veto a pair", () => {
    const queue = new MatchQueue((a, b) => !(a.accountId === "b" && b.accountId === "a"));
    queue.add(entry("a", { role: "venter" }));
    queue.add(entry("c", { role: "venter" }));
    expect(queue.add(entry("b", { role: "listener" }))?.accountId).toBe("c");
  });
});
