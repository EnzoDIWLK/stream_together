import type { Db } from './db';
import { hashToken, newToken } from './tokens';

export const SESSION_COOKIE = 'lamplight_session';
const SESSION_DAYS = 30;
const DAY = 24 * 3600 * 1000;

export interface SessionUser {
	id: string;
	email: string;
	name: string;
	timeZone: string;
}

/** Starts a session and returns the token for the cookie. */
export function createSession(
	db: Db,
	userId: string,
	now = Date.now()
): { token: string; expiresAt: number } {
	const token = newToken();
	const expiresAt = now + SESSION_DAYS * DAY;
	db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
		hashToken(token),
		userId,
		expiresAt
	);
	return { token, expiresAt };
}

/**
 * The signed-in user for a cookie token, or null. Sessions slide: one used in its last
 * 15 days is extended, so someone who comes back regularly stays signed in.
 */
export function validateSession(
	db: Db,
	token: string,
	now = Date.now()
): { user: SessionUser; expiresAt: number } | null {
	const hash = hashToken(token);
	const row = db
		.prepare(
			`SELECT s.expires_at, u.id, u.email, u.name, u.time_zone
			 FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
		)
		.get(hash) as
		{ expires_at: number; id: string; email: string; name: string; time_zone: string } | undefined;
	if (!row) return null;
	if (row.expires_at <= now) {
		db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
		return null;
	}
	let expiresAt = row.expires_at;
	if (expiresAt - now < 15 * DAY) {
		expiresAt = now + SESSION_DAYS * DAY;
		db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(expiresAt, hash);
	}
	return {
		user: { id: row.id, email: row.email, name: row.name, timeZone: row.time_zone },
		expiresAt
	};
}

export function deleteSession(db: Db, token: string) {
	db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}
