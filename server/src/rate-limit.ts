/** Allows at most `max` events in any window of `windowMs` milliseconds. */
export class SlidingWindow {
  private readonly max: number;
  private readonly windowMs: number;
  private timestamps: number[] = [];

  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  /** Records the event and returns true if it is allowed. Rejected events are not recorded. */
  allow(now: number): boolean {
    this.drop(now);
    if (this.timestamps.length >= this.max) return false;
    this.timestamps.push(now);
    return true;
  }

  /** Milliseconds until the next event would be allowed (0 if allowed now). */
  retryAfterMs(now: number): number {
    this.drop(now);
    const oldest = this.timestamps[0];
    if (this.timestamps.length < this.max || oldest === undefined) return 0;
    return oldest + this.windowMs - now;
  }

  isEmpty(now: number): boolean {
    this.drop(now);
    return this.timestamps.length === 0;
  }

  private drop(now: number): void {
    const cutoff = now - this.windowMs;
    this.timestamps = this.timestamps.filter((t) => t > cutoff);
  }
}

/** One sliding window per key (for example per IP address). */
export class KeyedRateLimiter {
  private readonly max: number;
  private readonly windowMs: number;
  private readonly windows = new Map<string, SlidingWindow>();
  private static readonly PRUNE_ABOVE = 10_000;

  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  allow(key: string, now: number): boolean {
    if (this.windows.size > KeyedRateLimiter.PRUNE_ABOVE) this.prune(now);
    let window = this.windows.get(key);
    if (!window) {
      window = new SlidingWindow(this.max, this.windowMs);
      this.windows.set(key, window);
    }
    return window.allow(now);
  }

  retryAfterMs(key: string, now: number): number {
    return this.windows.get(key)?.retryAfterMs(now) ?? 0;
  }

  private prune(now: number): void {
    for (const [key, window] of this.windows) {
      if (window.isEmpty(now)) this.windows.delete(key);
    }
  }
}
