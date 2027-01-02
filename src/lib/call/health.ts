/**
 * Decides how to nurse one call connection back to health. Kept apart from WebRTC so the rules
 * can be tested on their own; CallSession runs them every couple of seconds for each link.
 *
 * The ladder, gentlest first:
 * 1. "disconnected" for a few seconds (Wi-Fi hiccup, network switch): restart ICE, which finds
 *    a new network path without touching the call itself;
 * 2. still not connected long after that, or a negotiation stuck half-way (a message lost while
 *    someone's connection to the site dropped): rebuild the connection on both sides;
 * 3. the other person has been gone from the room for a while and the connection is dead:
 *    close it, so a fresh one starts when they come back.
 */

type LinkState = 'new' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'closed';

export interface LinkHealth {
	state: LinkState;
	/** Negotiation finished ("stable"), or an offer/answer is still in flight. */
	stable: boolean;
	/** When the link last changed state. */
	since: number;
	/** When ICE was last restarted, and the link last rebuilt (0 if never). */
	lastIceRestart: number;
	lastRebuild: number;
	/** Rebuilds since the last time it was connected, for backing off. */
	rebuilds: number;
	/** When the other person left the room's connection (null if they're there). */
	missingSince: number | null;
}

export type Action = 'none' | 'restart-ice' | 'rebuild' | 'close';

const DISCONNECTED_GRACE_MS = 3_000;
const ICE_RESTART_EVERY_MS = 8_000;
const REBUILD_AFTER_MS = 20_000;
const STUCK_NEGOTIATION_MS = 15_000;
const MISSING_GRACE_MS = 10_000;

/** Waits longer between rebuilds when they don't help: 0 s, 15 s, 30 s, 60 s, then every 2 minutes. */
const rebuildPause = (rebuilds: number) => [0, 15_000, 30_000, 60_000][rebuilds] ?? 120_000;

export function nextAction(link: LinkHealth, now: number): Action {
	const elapsed = now - link.since;
	if (link.missingSince !== null) {
		// They left the room's connection. A working call keeps going (their page may only be
		// reconnecting to the site); a dead one is closed after a short grace.
		return link.state !== 'connected' && now - link.missingSince > MISSING_GRACE_MS
			? 'close'
			: 'none';
	}
	if (link.state === 'connected' || link.state === 'closed') return 'none';
	const canRebuild = now - link.lastRebuild >= rebuildPause(link.rebuilds);

	if (link.state === 'disconnected' || link.state === 'failed') {
		if (elapsed >= REBUILD_AFTER_MS && canRebuild) return 'rebuild';
		const due = link.state === 'failed' || elapsed >= DISCONNECTED_GRACE_MS;
		if (due && now - link.lastIceRestart >= ICE_RESTART_EVERY_MS) return 'restart-ice';
		return 'none';
	}
	// 'new' or 'connecting': fine for a while, but a negotiation that never finishes, or a
	// connection that never gets going, is rebuilt.
	const stuck = !link.stable ? elapsed >= STUCK_NEGOTIATION_MS : elapsed >= REBUILD_AFTER_MS;
	return stuck && canRebuild ? 'rebuild' : 'none';
}
