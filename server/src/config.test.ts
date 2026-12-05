import { describe, expect, it } from "vitest";
import { InMemoryAccountStore, createAccount } from "./accounts.js";
import { loadConfig } from "./config.js";

describe("loadConfig", () => {
  it("uses the defaults: port 8080, all interfaces, online minimum 10", () => {
    expect(loadConfig({})).toEqual({
      port: 8080,
      host: "0.0.0.0",
      onlineDisplayMin: 10,
      adminToken: undefined,
      reportRetentionDays: 90,
      inactiveAccountMonths: 12,
    });
  });

  it("reads PORT and ONLINE_DISPLAY_MIN", () => {
    const config = loadConfig({ PORT: "9000", ONLINE_DISPLAY_MIN: "25" });
    expect(config.port).toBe(9000);
    expect(config.onlineDisplayMin).toBe(25);
  });

  it("accepts ONLINE_DISPLAY_MIN=0 for local testing", () => {
    expect(loadConfig({ ONLINE_DISPLAY_MIN: "0" }).onlineDisplayMin).toBe(0);
  });

  it("rejects values that are not whole numbers in range", () => {
    expect(() => loadConfig({ ONLINE_DISPLAY_MIN: "-1" })).toThrow("ONLINE_DISPLAY_MIN");
    expect(() => loadConfig({ ONLINE_DISPLAY_MIN: "many" })).toThrow("ONLINE_DISPLAY_MIN");
    expect(() => loadConfig({ ONLINE_DISPLAY_MIN: "2.5" })).toThrow("ONLINE_DISPLAY_MIN");
    expect(() => loadConfig({ PORT: "70000" })).toThrow("PORT");
  });
});

describe("InMemoryAccountStore thanks", () => {
  it("starts at 0 and counts each thank", async () => {
    const store = new InMemoryAccountStore();
    const { accountId, token } = await createAccount(store);
    expect(store.snapshot()[0]?.thanksCount).toBe(0);

    expect(await store.incrementThanks(accountId)).toBe(1);
    expect(await store.incrementThanks(accountId)).toBe(2);

    const stored = store.snapshot();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.thanksCount).toBe(2);
    // The updated record is the one found at the next login, and it still holds no token.
    expect((await store.findByTokenHash(stored[0]!.tokenHash))?.thanksCount).toBe(2);
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it("returns undefined for an unknown account", async () => {
    expect(await new InMemoryAccountStore().incrementThanks("nobody")).toBeUndefined();
  });
});
