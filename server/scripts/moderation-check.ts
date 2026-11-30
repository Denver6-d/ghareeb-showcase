// Diagnostic: how fast does the OpenAI moderation API answer this server?
//
//   npm run modcheck -- <text>
//
// Loads server/.env the same way the server does, then calls the moderation API 3 times in a row
// with the server's own client (OpenAIModerationClient), but with a 15 s timeout instead of the
// server's short one. For each call it prints the HTTP status, the latency, whether anything was
// flagged, and the 5 highest category scores.
//
// SECURITY: the API key is never printed, not even in part. On an error only the status code and
// the error type are printed: never the response body or headers, which could echo the request.
// The text itself is not printed either.

import { loadEnvFile } from "../src/config.js";
import { loadSafetyConfig, MODERATION_MODEL } from "../src/safety/config.js";
import { OpenAIModerationClient } from "../src/safety/moderation.js";

const CALLS = 3;
const TIMEOUT_MS = 15_000;

const USAGE = "Usage: npm run modcheck -- <text>";

function errorType(err: unknown): string {
  if (!(err instanceof Error)) return typeof err;
  // Network failures carry a system code (ECONNRESET, ENOTFOUND, UND_ERR_CONNECT_TIMEOUT...) on
  // their cause. Only that code is printed, never a message.
  const cause = (err as { cause?: unknown }).cause;
  const code = cause !== null && typeof cause === "object" ? (cause as { code?: unknown }).code : undefined;
  return typeof code === "string" ? `${err.name} (${code})` : err.name;
}

async function main(): Promise<void> {
  const text = process.argv.slice(2).join(" ").trim();
  if (text === "") {
    console.error(USAGE);
    process.exit(2);
  }

  loadEnvFile();
  const { openaiApiKey, moderationTimeoutMs } = loadSafetyConfig();
  if (openaiApiKey === undefined) {
    console.error("OPENAI_API_KEY is not set (in the environment or server/.env).");
    process.exit(2);
  }

  // Wraps the global fetch, which the server uses too, to see the status and when the headers
  // arrived. Nothing else is read from the response here.
  let status: number | undefined;
  let headersAt = 0;
  const timedFetch: typeof fetch = async (input, init) => {
    const response = await fetch(input, init);
    status = response.status;
    headersAt = performance.now();
    return response;
  };
  const client = new OpenAIModerationClient(openaiApiKey, timedFetch);

  console.log(`model ${MODERATION_MODEL}; server timeout ${moderationTimeoutMs} ms; this check: ${TIMEOUT_MS} ms`);
  for (let call = 1; call <= CALLS; call++) {
    status = undefined;
    headersAt = 0;
    const start = performance.now();
    try {
      const result = await client.moderate(text, AbortSignal.timeout(TIMEOUT_MS));
      const total = Math.round(performance.now() - start);
      const headers = Math.round(headersAt - start);
      const flagged = Object.values(result.flagged).some(Boolean);
      const top = Object.entries(result.scores)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 5)
        .map(([category, score]) => `${category}=${score.toFixed(4)}`)
        .join(", ");
      console.log(`#${call} HTTP ${status ?? "?"}  ${total} ms (headers after ${headers} ms)  flagged=${flagged}`);
      console.log(`   top: ${top}`);
    } catch (err) {
      const total = Math.round(performance.now() - start);
      console.log(`#${call} HTTP ${status ?? "none"}  ${total} ms  error: ${errorType(err)}`);
    }
  }
}

main().catch((err: unknown) => {
  console.error(`modcheck failed: ${errorType(err)}`);
  process.exit(1);
});
