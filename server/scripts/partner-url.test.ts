import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { ACCOUNTS_PATH, DEFAULT_SERVER_URL, resolveServerAddress, WS_PATH } from "./partner-url.js";

describe("resolveServerAddress", () => {
  it("with no --url and no PARTNER_URL uses the local server, exactly as before", () => {
    expect(DEFAULT_SERVER_URL).toBe("http://127.0.0.1:8080");
    expect(resolveServerAddress(undefined, undefined)).toEqual({
      origin: "http://127.0.0.1:8080",
      accountsUrl: "http://127.0.0.1:8080/v1/accounts",
      wsUrl: "ws://127.0.0.1:8080/v1/ws",
      source: "default",
    });
  });

  it("an empty or blank PARTNER_URL counts as unset", () => {
    expect(resolveServerAddress(undefined, "").source).toBe("default");
    expect(resolveServerAddress(undefined, "   ").source).toBe("default");
  });

  it("takes PARTNER_URL when there is no --url", () => {
    expect(resolveServerAddress(undefined, "https://ghareeb.example.com")).toEqual({
      origin: "https://ghareeb.example.com",
      accountsUrl: "https://ghareeb.example.com/v1/accounts",
      wsUrl: "wss://ghareeb.example.com/v1/ws",
      source: "PARTNER_URL",
    });
  });

  it("--url wins over PARTNER_URL", () => {
    const address = resolveServerAddress("http://192.168.1.20:8080", "https://ghareeb.example.com");
    expect(address.source).toBe("--url");
    expect(address.wsUrl).toBe("ws://192.168.1.20:8080/v1/ws");
  });

  it.each([
    ["https://ghareeb.example.com", "wss://ghareeb.example.com/v1/ws"],
    ["https://ghareeb.example.com/", "wss://ghareeb.example.com/v1/ws"],
    ["HTTPS://GHAREEB.EXAMPLE.COM", "wss://ghareeb.example.com/v1/ws"],
    ["https://example.com:8443", "wss://example.com:8443/v1/ws"],
    ["https://example.com:443", "wss://example.com/v1/ws"],
    ["http://localhost:8080", "ws://localhost:8080/v1/ws"],
    ["http://example.com:80", "ws://example.com/v1/ws"],
    ["http://[::1]:8080", "ws://[::1]:8080/v1/ws"],
    ["  https://ghareeb.example.com  ", "wss://ghareeb.example.com/v1/ws"],
  ])("maps %s to %s (https → wss with TLS, http → ws)", (input, wsUrl) => {
    expect(resolveServerAddress(input, undefined).wsUrl).toBe(wsUrl);
  });

  it("drops any path, query or fragment and uses the server's own paths", () => {
    const address = resolveServerAddress("https://ghareeb.example.com/healthz?x=1#top", undefined);
    expect(address.origin).toBe("https://ghareeb.example.com");
    expect(address.accountsUrl).toBe("https://ghareeb.example.com/v1/accounts");
    expect(address.wsUrl).toBe("wss://ghareeb.example.com/v1/ws");
  });

  it.each([
    ["ghareeb.example.com", "--url \"ghareeb.example.com\" is not a valid URL"],
    ["wss://ghareeb.example.com", "--url must start with http:// or https://"],
    ["ftp://example.com", "--url must start with http:// or https://"],
    ["", "--url is empty"],
  ])("rejects --url %j", (input, message) => {
    expect(() => resolveServerAddress(input, undefined)).toThrow(message);
  });

  it("names PARTNER_URL in the error when that is where the bad address came from", () => {
    expect(() => resolveServerAddress(undefined, "not a url")).toThrow('PARTNER_URL "not a url" is not a valid URL');
  });

  it("uses the paths the server really serves", async () => {
    const app = await buildApp();
    try {
      await app.ready();
      expect(app.hasRoute({ method: "POST", url: ACCOUNTS_PATH })).toBe(true);
      expect(app.hasRoute({ method: "GET", url: WS_PATH })).toBe(true);
    } finally {
      await app.close();
    }
  });
});
