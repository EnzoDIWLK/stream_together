/**
 * Tells the open pages of a space that something changed, so both people see a new
 * plan, film or partner without reloading. In memory: the site runs as one process.
 */

type Listener = () => void;

const listeners = new Map<string, Set<Listener>>();

/** Calls `listener` whenever the space changes; returns a function that stops it. */
export function onSpaceChange(spaceId: string, listener: Listener): () => void {
	let set = listeners.get(spaceId);
	if (!set) {
		set = new Set();
		listeners.set(spaceId, set);
	}
	set.add(listener);
	return () => {
		set.delete(listener);
		if (!set.size) listeners.delete(spaceId);
	};
}

export function spaceChanged(spaceId: string) {
	for (const listener of listeners.get(spaceId) ?? []) {
		try {
			listener();
		} catch {
			// A closed page's stream: its own cleanup removes it.
		}
	}
}

/** How many pages listen to a space (for tests). */
export function listenerCount(spaceId: string): number {
	return listeners.get(spaceId)?.size ?? 0;
}
