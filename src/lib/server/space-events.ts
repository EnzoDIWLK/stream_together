import { db as appDb, type Db } from './db';

/**
 * Tells the open pages of a space that something changed, so both people see a new
 * plan, film or partner without reloading. In memory: the site runs as one process.
 *
 * Pages listen per person, not per space: someone's space changes when they join their
 * partner's, and a page opened before that must still hear about the new space.
 */

type Listener = () => void;

const listeners = new Map<string, Set<Listener>>();

/** Calls `listener` whenever this person's space changes; returns a function that stops it. */
export function onUserChange(userId: string, listener: Listener): () => void {
	let set = listeners.get(userId);
	if (!set) {
		set = new Set();
		listeners.set(userId, set);
	}
	set.add(listener);
	return () => {
		set.delete(listener);
		if (!set.size) listeners.delete(userId);
	};
}

export function notifyUsers(userIds: Iterable<string>) {
	for (const id of userIds) {
		for (const listener of listeners.get(id) ?? []) {
			try {
				listener();
			} catch {
				// A closed page's stream: its own cleanup removes it.
			}
		}
	}
}

/** Tells everyone currently in the space. */
export function spaceChanged(spaceId: string, database: Db = appDb()) {
	const rows = database
		.prepare('SELECT user_id FROM couple_members WHERE couple_id = ?')
		.all(spaceId) as Array<{ user_id: string }>;
	notifyUsers(rows.map((r) => r.user_id));
}

/** How many pages listen for a person (for tests). */
export function listenerCount(userId: string): number {
	return listeners.get(userId)?.size ?? 0;
}
