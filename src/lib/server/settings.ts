import { getSpace, isTimeZone, MIN_PASSWORD } from './accounts';
import { transaction, type Db } from './db';
import { hashPassword, verifyPassword } from './password';
import { hashToken, newId } from './tokens';
import { setReview } from './together';
import type { SkyMode } from '#lib/time/sun.js';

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
					`SELECT id, title, added_by AS addedBy, added_at AS addedAt, watched_at AS watchedAt
					 FROM watchlist WHERE couple_id = ? ORDER BY added_at`
				)
				.all(space.id) as Array<{
				id: string;
				title: string;
				addedBy: string | null;
				addedAt: number;
				watchedAt: number | null;
			}>)
		: [];
	const allReviews = space
		? (db
				.prepare(
					`SELECT r.film_id AS filmId, r.user_id AS userId, r.rating, r.note
					 FROM film_reviews r JOIN watchlist w ON w.id = r.film_id WHERE w.couple_id = ?`
				)
				.all(space.id) as Array<{
				filmId: string;
				userId: string;
				rating: number | null;
				note: string;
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
			watchedAt: iso(f.watchedAt),
			reviews: allReviews
				.filter((r) => r.filmId === f.id)
				.map((r) => ({ by: who(r.userId), rating: r.rating, note: r.note }))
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

/**
 * Largest file accepted by importData's caller (under adapter-node's default 512 KB request
 * limit), and most items read from one file.
 */
export const IMPORT_MAX_BYTES = 500 * 1024;
const IMPORT_MAX_ITEMS = 1000;

export interface ImportResult {
	plansAdded: number;
	filmsAdded: number;
	/** Items already in the space (same plan at the same time, or same film), left as they are. */
	skipped: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown) => (typeof v === 'string' ? v : null);
const time = (v: unknown) => {
	const ms = typeof v === 'string' ? Date.parse(v) : NaN;
	return Number.isNaN(ms) ? null : ms;
};

/**
 * Adds the plans, watch list and free hours of a file made by "Download my data" to
 * the person's space. Nothing is replaced or deleted: items already there are skipped,
 * and items that don't read correctly are left out. Returns null when the file isn't
 * a Gongchanjuan export at all.
 */
export function importData(
	db: Db,
	userId: string,
	data: unknown,
	now = Date.now()
): ImportResult | null {
	if (!isRecord(data) || !isRecord(data.account)) return null;
	const plans = Array.isArray(data.plans) ? data.plans.slice(0, IMPORT_MAX_ITEMS) : null;
	const films = Array.isArray(data.watchList) ? data.watchList.slice(0, IMPORT_MAX_ITEMS) : null;
	if (!plans || !films) return null;
	const space = getSpace(db, userId);
	if (!space) return null;

	// The file names people, not accounts: match them to the people in this space.
	const byName = new Map<string, string>([[space.me.name, space.me.id]]);
	if (space.partner) byName.set(space.partner.name, space.partner.id);
	const who = (v: unknown) => byName.get(text(v) ?? '') ?? null;
	const kinds = ['visit', 'call', 'date', 'other'];
	const cleanTitle = (v: unknown) => {
		const t = (text(v) ?? '').trim().replace(/\s+/g, ' ');
		return t && t.length <= 80 ? t : null;
	};

	const result: ImportResult = { plansAdded: 0, filmsAdded: 0, skipped: 0 };
	transaction(db, () => {
		const planExists = db.prepare(
			'SELECT 1 FROM plans WHERE couple_id = ? AND kind = ? AND title = ? AND starts_at = ?'
		);
		const addPlan = db.prepare(
			`INSERT INTO plans (id, couple_id, kind, title, starts_at, created_by, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`
		);
		for (const p of plans) {
			if (!isRecord(p)) continue;
			const kind = text(p.kind);
			const title = cleanTitle(p.title);
			const startsAt = time(p.startsAt);
			if (!kind || !kinds.includes(kind) || !title || startsAt === null) continue;
			if (planExists.get(space.id, kind, title, startsAt)) {
				result.skipped++;
				continue;
			}
			addPlan.run(newId(), space.id, kind, title, startsAt, who(p.addedBy), time(p.addedAt) ?? now);
			result.plansAdded++;
		}

		const filmExists = db.prepare(
			'SELECT 1 FROM watchlist WHERE couple_id = ? AND title = ? COLLATE NOCASE'
		);
		const addFilm = db.prepare(
			`INSERT INTO watchlist (id, couple_id, title, added_by, added_at, watched_at)
			 VALUES (?, ?, ?, ?, ?, ?)`
		);
		for (const f of films) {
			if (!isRecord(f)) continue;
			const title = cleanTitle(f.title);
			if (!title) continue;
			if (filmExists.get(space.id, title)) {
				result.skipped++;
				continue;
			}
			const filmId = newId();
			addFilm.run(
				filmId,
				space.id,
				title,
				who(f.addedBy),
				time(f.addedAt) ?? now,
				time(f.watchedAt)
			);
			result.filmsAdded++;
			// Ratings and notes, for the people of this space the file names.
			for (const r of Array.isArray(f.reviews) ? f.reviews.slice(0, 10) : []) {
				if (!isRecord(r)) continue;
				const userId = who(r.by);
				if (!userId) continue;
				setReview(db, space.id, filmId, userId, {
					rating: typeof r.rating === 'number' ? r.rating : null,
					note: text(r.note) ?? ''
				});
			}
		}

		const hours = isRecord(data.account) ? data.account.freeHours : null;
		if (isRecord(hours)) {
			const from = Number(hours.from);
			const to = Number(hours.to);
			const ok = (h: number) => Number.isFinite(h) && h >= 0 && h <= 24 && Number.isInteger(h * 2);
			if (ok(from) && ok(to) && from < to) {
				db.prepare('UPDATE users SET free_from = ?, free_to = ? WHERE id = ?').run(
					from,
					to,
					userId
				);
			}
		}
	});
	return result;
}

/** How this person's windows draw the sun: simple 6:00–18:00, or real sunrise and sunset. */
export function skyMode(db: Db, userId: string): SkyMode {
	const row = db.prepare('SELECT sky FROM users WHERE id = ?').get(userId) as
		{ sky: SkyMode } | undefined;
	return row?.sky === 'real' ? 'real' : 'simple';
}

export function setSkyMode(db: Db, userId: string, mode: SkyMode) {
	db.prepare('UPDATE users SET sky = ? WHERE id = ?').run(
		mode === 'real' ? 'real' : 'simple',
		userId
	);
}
