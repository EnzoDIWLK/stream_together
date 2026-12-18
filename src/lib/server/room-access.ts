import { getSpace, type Space } from './accounts';
import { db } from './db';

/** The person's space if this movie room is theirs; null otherwise. */
export function roomSpace(userId: string, code: string): Space | null {
	const space = getSpace(db(), userId);
	return space?.roomCode === code ? space : null;
}
