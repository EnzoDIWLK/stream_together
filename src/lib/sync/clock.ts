/**
 * Shared clock between two browsers, estimated NTP-style from pings to the realtime server.
 * Once both sides know their offset to the server clock, "play at shared time T" starts
 * both films on the same frame, however far the server is.
 */

export interface ClockSample {
	/** Local time when the ping left (ms). */
	sent: number;
	/** Server time in the reply (ms). */
	server: number;
	/** Local time when the reply arrived (ms). */
	received: number;
}

export interface ClockEstimate {
	/** Add to local time to get shared (server) time, in ms. */
	offset: number;
	/** Round trip of the sample used, in ms. */
	rtt: number;
}

/**
 * Uses the sample with the shortest round trip: it has the least room for asymmetric delay,
 * so its midpoint is the best guess of when the server read its clock.
 */
export function estimateClock(samples: readonly ClockSample[]): ClockEstimate | null {
	let best: ClockSample | null = null;
	for (const s of samples) {
		if (s.received < s.sent) continue;
		if (!best || s.received - s.sent < best.received - best.sent) best = s;
	}
	if (!best) return null;
	const rtt = best.received - best.sent;
	return { offset: best.server - (best.sent + best.received) / 2, rtt };
}

/**
 * How far ahead to schedule an action so the partner receives it in time.
 * A message travels to the server and on to the partner: about one full round trip of ours,
 * plus a margin for the partner's own connection. Bounded so pressing play never feels slow.
 */
export function leadTime(rtt: number): number {
	return Math.min(2000, Math.max(300, Math.round(rtt * 2 + 150)));
}
