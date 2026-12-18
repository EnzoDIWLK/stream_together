import { randomUUID } from 'node:crypto';
import type { Db } from './db';

/**
 * What a couple keeps together in their space: plans (visits, calls, dates),
 * a watch list for the movie room, and each person's free hours.
 * Every change is checked against the couple, so one space can't touch another's.
 */

const PLAN_KINDS = ['visit', 'call', 'date', 'other'] as const;
export type PlanKind = (typeof PLAN_KINDS)[number];

const TITLE_MAX = 80;

export interface Plan {
	id: string;
	kind: PlanKind;
	title: string;
	/** UTC milliseconds. */
	startsAt: number;
	createdBy: string | null;
}

export interface Film {
	id: string;
	title: string;
	addedBy: string | null;
	addedAt: number;
	watchedAt: number | null;
}

export function isPlanKind(value: string): value is PlanKind {
	return (PLAN_KINDS as readonly string[]).includes(value);
}

/** Trimmed title, or null when empty or too long. */
export function cleanTitle(value: string): string | null {
	const title = value.trim().replace(/\s+/g, ' ');
	return title && title.length <= TITLE_MAX ? title : null;
}

/** Plans from `since` on (a few hours back, so tonight's call stays visible), soonest first. */
export function upcomingPlans(db: Db, coupleId: string, since: number): Plan[] {
	return db
		.prepare(
			`SELECT id, kind, title, starts_at AS startsAt, created_by AS createdBy
			 FROM plans WHERE couple_id = ? AND starts_at >= ? ORDER BY starts_at LIMIT 50`
		)
		.all(coupleId, since) as unknown as Plan[];
}

/** The next visit still to come, if any. */
export function nextVisit(db: Db, coupleId: string, now: number): Plan | null {
	const row = db
		.prepare(
			`SELECT id, kind, title, starts_at AS startsAt, created_by AS createdBy
			 FROM plans WHERE couple_id = ? AND kind = 'visit' AND starts_at > ?
			 ORDER BY starts_at LIMIT 1`
		)
		.get(coupleId, now) as unknown as Plan | undefined;
	return row ?? null;
}

export function addPlan(
	db: Db,
	coupleId: string,
	userId: string,
	plan: { kind: PlanKind; title: string; startsAt: number },
	now = Date.now()
): string {
	const id = randomUUID();
	db.prepare(
		`INSERT INTO plans (id, couple_id, kind, title, starts_at, created_by, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`
	).run(id, coupleId, plan.kind, plan.title, plan.startsAt, userId, now);
	return id;
}

/** Deletes one of the couple's plans; false when it isn't theirs or no longer exists. */
export function deletePlan(db: Db, coupleId: string, planId: string): boolean {
	return (
		db.prepare('DELETE FROM plans WHERE id = ? AND couple_id = ?').run(planId, coupleId).changes > 0
	);
}

/** Films still to watch first (oldest first), then watched ones (latest first). */
export function watchlist(db: Db, coupleId: string): Film[] {
	return db
		.prepare(
			`SELECT id, title, added_by AS addedBy, added_at AS addedAt, watched_at AS watchedAt
			 FROM watchlist WHERE couple_id = ?
			 ORDER BY watched_at IS NOT NULL, watched_at DESC, added_at
			 LIMIT 200`
		)
		.all(coupleId) as unknown as Film[];
}

export function addFilm(
	db: Db,
	coupleId: string,
	userId: string,
	title: string,
	now = Date.now()
): string {
	const id = randomUUID();
	db.prepare(
		'INSERT INTO watchlist (id, couple_id, title, added_by, added_at) VALUES (?, ?, ?, ?, ?)'
	).run(id, coupleId, title, userId, now);
	return id;
}

/** Marks a film watched, or back to "to watch". */
export function setWatched(
	db: Db,
	coupleId: string,
	filmId: string,
	watched: boolean,
	now = Date.now()
): boolean {
	return (
		db
			.prepare('UPDATE watchlist SET watched_at = ? WHERE id = ? AND couple_id = ?')
			.run(watched ? now : null, filmId, coupleId).changes > 0
	);
}

export function removeFilm(db: Db, coupleId: string, filmId: string): boolean {
	return (
		db.prepare('DELETE FROM watchlist WHERE id = ? AND couple_id = ?').run(filmId, coupleId)
			.changes > 0
	);
}

export interface FreeHours {
	from: number;
	to: number;
}

/** When each person is usually free to call, in their own local hours. */
export function freeHours(db: Db, userIds: string[]): Record<string, FreeHours> {
	const result: Record<string, FreeHours> = {};
	const get = db.prepare('SELECT free_from AS "from", free_to AS "to" FROM users WHERE id = ?');
	for (const id of userIds) {
		const row = get.get(id) as unknown as FreeHours | undefined;
		if (row) result[id] = row;
	}
	return result;
}

/** Valid hours are whole or half hours from 0 to 24, with `from` before `to`. */
export function validFreeHours(from: number, to: number): boolean {
	const ok = (h: number) => Number.isFinite(h) && h >= 0 && h <= 24 && Number.isInteger(h * 2);
	return ok(from) && ok(to) && from < to;
}

export function setFreeHours(db: Db, userId: string, hours: FreeHours) {
	db.prepare('UPDATE users SET free_from = ?, free_to = ? WHERE id = ?').run(
		hours.from,
		hours.to,
		userId
	);
}

/** Changes one of the couple's plans; false when it isn't theirs. */
export function updatePlan(
	db: Db,
	coupleId: string,
	planId: string,
	plan: { kind: PlanKind; title: string; startsAt: number }
): boolean {
	return (
		db
			.prepare('UPDATE plans SET kind = ?, title = ?, starts_at = ? WHERE id = ? AND couple_id = ?')
			.run(plan.kind, plan.title, plan.startsAt, planId, coupleId).changes > 0
	);
}

/** Plans that already happened, newest first (for the Plans page). */
export function pastPlans(db: Db, coupleId: string, before: number, limit = 30): Plan[] {
	return db
		.prepare(
			`SELECT id, kind, title, starts_at AS startsAt, created_by AS createdBy
			 FROM plans WHERE couple_id = ? AND starts_at < ? ORDER BY starts_at DESC LIMIT ?`
		)
		.all(coupleId, before, limit) as unknown as Plan[];
}

export interface Review {
	filmId: string;
	userId: string;
	rating: number | null;
	note: string;
	updatedAt: number;
}

const NOTE_MAX = 1000;

/** Saves this person's rating (1–5, or none) and note for a film of their watch list. */
export function setReview(
	db: Db,
	coupleId: string,
	filmId: string,
	userId: string,
	review: { rating: number | null; note: string },
	now = Date.now()
): boolean {
	const owned = db
		.prepare('SELECT 1 FROM watchlist WHERE id = ? AND couple_id = ?')
		.get(filmId, coupleId);
	if (!owned) return false;
	const rating =
		review.rating !== null &&
		Number.isInteger(review.rating) &&
		review.rating >= 1 &&
		review.rating <= 5
			? review.rating
			: null;
	const note = review.note.trim().slice(0, NOTE_MAX);
	db.prepare(
		`INSERT INTO film_reviews (film_id, user_id, rating, note, updated_at) VALUES (?, ?, ?, ?, ?)
		 ON CONFLICT (film_id, user_id) DO UPDATE SET rating = excluded.rating, note = excluded.note,
		 updated_at = excluded.updated_at`
	).run(filmId, userId, rating, note, now);
	return true;
}

/** Every rating and note in the couple's watch list. */
export function reviews(db: Db, coupleId: string): Review[] {
	return db
		.prepare(
			`SELECT r.film_id AS filmId, r.user_id AS userId, r.rating, r.note, r.updated_at AS updatedAt
			 FROM film_reviews r JOIN watchlist w ON w.id = r.film_id WHERE w.couple_id = ?`
		)
		.all(coupleId) as unknown as Review[];
}
