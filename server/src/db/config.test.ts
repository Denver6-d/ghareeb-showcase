import { describe, expect, it } from "vitest";
import { isProduction } from "../config.js";
import { loadSafetyConfig } from "../safety/config.js";
import { loadDatabaseConfig } from "./config.js";

const URL_WITH_PASSWORD = "postgres://ghareeb:s3cret-Passw0rd@127.0.0.1:5432/ghareeb";

describe("isProduction", () => {
  it("is true only for NODE_ENV=production", () => {
    expect(isProduction({ NODE_ENV: "production" })).toBe(true);
    expect(isProduction({ NODE_ENV: " production " })).toBe(true);
    expect(isProduction({})).toBe(false);
    expect(isProduction({ NODE_ENV: "" })).toBe(false);
    expect(isProduction({ NODE_ENV: "development" })).toBe(false);
    expect(isProduction({ NODE_ENV: "test" })).toBe(false);
  });
});

describe("loadDatabaseConfig", () => {
  it("in development, a missing DATABASE_URL means no database", () => {
    expect(loadDatabaseConfig({})).toEqual({ url: undefined });
    expect(loadDatabaseConfig({ DATABASE_URL: "   " })).toEqual({ url: undefined });
    expect(loadDatabaseConfig({ NODE_ENV: "development" })).toEqual({ url: undefined });
  });

  it("in production, a missing DATABASE_URL refuses to start", () => {
    expect(() => loadDatabaseConfig({ NODE_ENV: "production" })).toThrow("DATABASE_URL is required");
    expect(() => loadDatabaseConfig({ NODE_ENV: "production", DATABASE_URL: "" })).toThrow(
      "DATABASE_URL is required",
    );
  });

  it("reads the URL, in development and in production", () => {
    expect(loadDatabaseConfig({ DATABASE_URL: ` ${URL_WITH_PASSWORD} ` })).toEqual({ url: URL_WITH_PASSWORD });
    expect(loadDatabaseConfig({ NODE_ENV: "production", DATABASE_URL: URL_WITH_PASSWORD })).toEqual({
      url: URL_WITH_PASSWORD,
    });
    expect(loadDatabaseConfig({ DATABASE_URL: "postgresql://u:p@db.example.com/ghareeb?sslmode=require" }).url).toBe(
      "postgresql://u:p@db.example.com/ghareeb?sslmode=require",
    );
  });

  it("rejects a value that is not a PostgreSQL URL, without repeating it", () => {
    expect(() => loadDatabaseConfig({ DATABASE_URL: "postgres://" })).toThrow("must be a PostgreSQL URL");
    for (const value of ["ghareeb-db", "mysql://u:hunter2@host/db", "http://hunter2@host"]) {
      let message = "";
      try {
        loadDatabaseConfig({ DATABASE_URL: value });
      } catch (err) {
        message = err instanceof Error ? err.message : "";
      }
      expect(message, value).toContain("DATABASE_URL must be a PostgreSQL URL");
      expect(message, value).not.toContain("hunter2");
      expect(message, value).not.toContain(value);
    }
  });
});

describe("OPENAI_API_KEY in production", () => {
  it("in development, a missing key only turns the moderation layer off", () => {
    expect(loadSafetyConfig({}).openaiApiKey).toBeUndefined();
    expect(loadSafetyConfig({ NODE_ENV: "development", OPENAI_API_KEY: " " }).openaiApiKey).toBeUndefined();
  });

  it("in production, a missing key refuses to start", () => {
    expect(() => loadSafetyConfig({ NODE_ENV: "production" })).toThrow("OPENAI_API_KEY is required");
    expect(() => loadSafetyConfig({ NODE_ENV: "production", OPENAI_API_KEY: "  " })).toThrow(
      "OPENAI_API_KEY is required",
    );
  });

  it("in production, with a key it starts, and the key is not in any error", () => {
    const key = "sk-test-not-a-real-key-123456";
    expect(loadSafetyConfig({ NODE_ENV: "production", OPENAI_API_KEY: key }).openaiApiKey).toBe(key);
    // A bad timeout is still reported, without the key.
    let message = "";
    try {
      loadSafetyConfig({ NODE_ENV: "production", OPENAI_API_KEY: key, MODERATION_TIMEOUT_MS: "fast" });
    } catch (err) {
      message = err instanceof Error ? err.message : "";
    }
    expect(message).toContain("MODERATION_TIMEOUT_MS");
    expect(message).not.toContain(key);
  });
});
