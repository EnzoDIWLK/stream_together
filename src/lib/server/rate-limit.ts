/**
 * A small in-memory limiter: at most `limit` attempts per key in a sliding `windowMs`.
 * Enough for one server; it resets when the server restarts.
 */
export class RateLimiter {
	#hits = new Map<string, number[]>();
	constructor(
		private readonly limit: number,
		private readonly windowMs: number
	) {}

	/** Records an attempt; false when the key is over the limit. */
	attempt(key: string, now = Date.now()): boolean {
		const recent = (this.#hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
		if (recent.length >= this.limit) {
			this.#hits.set(key, recent);
			return false;
		}
		recent.push(now);
		this.#hits.set(key, recent);
		return true;
	}

	reset(key: string) {
		this.#hits.delete(key);
	}
}
