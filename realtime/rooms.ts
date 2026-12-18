/** Room kinds, shared by the site and the realtime service. */

/** A couple's private room: the two of them, with tickets from the site. */
export const MAX_PRIVATE_PEERS = 2;
/** A guest room: anyone with the link, no account, a few friends at most. */
export const MAX_GUEST_PEERS = 4;

/** Guest room codes start with this; every other code is a private room. */
const GUEST_PREFIX = 'g-';

export function isGuestRoom(code: string): boolean {
	return code.startsWith(GUEST_PREFIX);
}

/** A guest room code from a regular room code, e.g. "g-amber-window-k7m2qx9p". */
export function guestRoomCode(code: string): string {
	return `${GUEST_PREFIX}${code}`;
}

/** The reactions people can send over the film. */
export const REACTIONS = ['❤️', '😂', '😮', '😢', '👏', '🔥', '🍿', '😘'] as const;
export type Reaction = (typeof REACTIONS)[number];
