import { getSpace, isTimeZone, MIN_PASSWORD } from './accounts';
import { transaction, type Db } from './db';
import { hashPassword, verifyPassword } from './password';
import { hashToken } from './tokens';

/** Account settings: profile, password, data export and deleting the account. */

const NAME_MAX = 40;

export type ProfileError = 'name-missing' | 'time-zone-invalid';

export function updateProfile(
	db: Db,
	userId: string,
	input: { name: string; timeZone: string }
): ProfileError[] {
	const name = input.name.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);
	const errors: ProfileError[] = [];
	if (!name) errors.push('name-missing');
	if (!isTimeZone(input.timeZone)) errors.push('time-zone-invalid');
	if (!errors.length) {
		db.prepare('UPDATE users SET name = ?, time_zone = ? WHERE id = ?').run(
			name,
			input.timeZone,
			userId
		);
	}
	return errors;
}

async function passwordMatches(db: Db, userId: string, password: string): Promise<boolean> {
	const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as
		{ password_hash: string } | undefined;
	return !!row && (await verifyPassword(password, row.password_hash));
}

export type PasswordError = 'current-wrong' | 'password-short';

/**
 * Changes the password after checking the current one. Every other session of the
 * account is signed out; the one given (this browser) stays signed in.
 */
export async function changePassword(
	db: Db,
	userId: string,
	current: string,
	next: string,
	keepToken: string | null
): Promise<PasswordError | null> {
	if (next.length < MIN_PASSWORD || next.length > 256) return 'password-short';
	if (!(await passwordMatches(db, userId, current))) return 'current-wrong';
	const hash = await hashPassword(next);
	transaction(db, () => {
		db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, userId);
		db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').run(
			userId,
			keepToken ? hashToken(keepToken) : ''
		);
	});
	return null;
}

/** Everything the site keeps about the person and their space, as plain data. */
export function exportData(db: Db, userId: string, now = Date.now()) {
	const user = db
		.prepare(
			`SELECT name, email, time_zone AS timeZone, created_at AS createdAt,
			        free_from AS freeFrom, free_to AS freeTo
			 FROM users WHERE id = ?`
		)
		.get(userId) as
		| {
				name: string;
				email: string;
				timeZone: string;
				createdAt: number;
				freeFrom: number;
				freeTo: number;
		  }
		| undefined;
	if (!user) return null;
	const space = getSpace(db, userId);
	const names = new Map<string, string>([[userId, user.name]]);
	if (space?.partner) names.set(space.partner.id, space.partner.name);
	const who = (id: string | null) => (id ? (names.get(id) ?? null) : null);
	const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

	const plans = space
		? (db
				.prepare(
					`SELECT kind, title, starts_at AS startsAt, created_by AS createdBy, created_at AS createdAt
					 FROM plans WHERE couple_id = ? ORDER BY starts_at`
				)
				.all(space.id) as Array<{
				kind: string;
				title: string;
				startsAt: number;
				createdBy: string | null;
				createdAt: number;
			}>)
		: [];
	const films = space
		? (db
				.prepare(
					`SELECT title, added_by AS addedBy, added_at AS addedAt, watched_at AS watchedAt
					 FROM watchlist WHERE couple_id = ? ORDER BY added_at`
				)
				.all(space.id) as Array<{
				title: string;
				addedBy: string | null;
				addedAt: number;
				watchedAt: number | null;
			}>)
		: [];

	return {
		exportedAt: iso(now),
		account: {
			name: user.name,
			email: user.email,
			timeZone: user.timeZone,
			createdAt: iso(user.createdAt),
			freeHours: { from: user.freeFrom, to: user.freeTo }
		},
		space: space
			? {
					movieRoom: space.roomCode,
					partner: space.partner
						? { name: space.partner.name, timeZone: space.partner.timeZone }
						: null
				}
			: null,
		plans: plans.map((p) => ({
			kind: p.kind,
			title: p.title,
			startsAt: iso(p.startsAt),
			addedBy: who(p.createdBy),
			addedAt: iso(p.createdAt)
		})),
		watchList: films.map((f) => ({
			title: f.title,
			addedBy: who(f.addedBy),
			addedAt: iso(f.addedAt),
			watchedAt: iso(f.watchedAt)
		}))
	};
}

/**
 * Deletes the account after checking the password. Sessions and invites go with it.
 * When a partner remains, they keep the space and what you planned together; when
 * nobody remains, the space and everything in it are deleted too.
 * Returns the space a partner is still in (to update their page), or false when the
 * password is wrong.
 */
export async function deleteAccount(
	db: Db,
	userId: string,
	password: string
): Promise<{ partnerSpace: string | null } | false> {
	if (!(await passwordMatches(db, userId, password))) return false;
	return transaction(db, () => {
		const space = getSpace(db, userId);
		db.prepare('DELETE FROM users WHERE id = ?').run(userId);
		if (space && !space.partner) {
			db.prepare('DELETE FROM couples WHERE id = ?').run(space.id);
			return { partnerSpace: null };
		}
		return { partnerSpace: space?.id ?? null };
	});
}
