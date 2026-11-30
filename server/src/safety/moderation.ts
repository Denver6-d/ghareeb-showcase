import { MODERATION_MODEL, MODERATION_URL } from "./config.js";

// Layer 2: the OpenAI Moderation API.
// PRIVACY: the message text is sent to OpenAI for this check and to nowhere else. No account
// id or other identifier is sent with it. Nothing here logs the text or the API key, and
// errors carry only a status code.

/** What the moderation service said about one message, by category name. */
export interface ModerationResult {
  /** Categories the service itself flagged. */
  readonly flagged: Readonly<Record<string, boolean>>;
  /** Score from 0 to 1 for each category. */
  readonly scores: Readonly<Record<string, number>>;
}

/** Checks one message. Tests replace this with a fake, so they never use the network. */
export interface ModerationClient {
  moderate(text: string, signal: AbortSignal): Promise<ModerationResult>;
}

export class ModerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModerationError";
  }
}

export class OpenAIModerationClient implements ModerationClient {
  private readonly apiKey: string;
  private readonly fetchFn: typeof fetch;

  constructor(apiKey: string, fetchFn: typeof fetch = fetch) {
    this.apiKey = apiKey;
    this.fetchFn = fetchFn;
  }

  async moderate(text: string, signal: AbortSignal): Promise<ModerationResult> {
    const response = await this.fetchFn(MODERATION_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ model: MODERATION_MODEL, input: text }),
      signal,
    });
    // Only the status: the response body could repeat the input.
    if (!response.ok) throw new ModerationError(`moderation API answered HTTP ${response.status}`);

    const body = (await response.json()) as {
      results?: { categories?: Record<string, unknown>; category_scores?: Record<string, unknown> }[];
    };
    const result = body.results?.[0];
    if (!result) throw new ModerationError("moderation API returned no result");

    const flagged: Record<string, boolean> = {};
    for (const [category, value] of Object.entries(result.categories ?? {})) {
      flagged[category] = value === true;
    }
    const scores: Record<string, number> = {};
    for (const [category, value] of Object.entries(result.category_scores ?? {})) {
      if (typeof value === "number") scores[category] = value;
    }
    return { flagged, scores };
  }
}
