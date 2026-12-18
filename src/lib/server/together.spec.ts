import { beforeEach, describe, expect, it } from 'vitest';
import { acceptInvite, createInvite, getSpace, signUp } from './accounts';
import { openDb, type Db } from './db';
import {
	addFilm,
	addPlan,
	cleanTitle,
	deletePlan,
	freeHours,
	nextVisit,
	pastPlans,
	removeFilm,
	reviews,
	setFreeHours,
	setReview,
	setWatched,
	upcomingPlans,
	updatePlan,
	validFreeHours,
	watchlist
} from './together';

let db: Db;
let enzo: string;
let vicky: string;
let couple: string;
let otherCouple: string;

async function account(name: string, timeZone: string) {
	const result = await signUp(db, {
		email: `${name}@example.com`,
		password: 'a long enough password',
		name,
		timeZone
	});
	if (!result.ok) throw new Error(result.errors.join());
	return result.userId;
}

beforeEach(async () => {
	db = openDb(':memory:');
	enzo = await account('enzo', 'Europe/Paris');
	vicky = await account('vicky', 'Asia/Shanghai');
	const sam = await account('sam', 'UTC');
	const invite = createInvite(db, enzo);
	if (!invite || !acceptInvite(db, vicky, invite.code).ok) throw new Error('join failed');
	couple = getSpace(db, enzo)?.id ?? '';
	otherCouple = getSpace(db, sam)?.id ?? '';
});

describe('plans', () => {
	it('lists upcoming plans soonest first and finds the next visit', () => {
		const now = Date.parse('2027-01-01T00:00:00Z');
		addPlan(db, couple, enzo, { kind: 'call', title: 'Sunday call', startsAt: now + 3600_000 });
		addPlan(db, couple, vicky, {
			kind: 'visit',
			title: 'Vicky lands in Toulouse',
			startsAt: now + 9e8
		});
		addPlan(db, couple, vicky, { kind: 'visit', title: 'Past visit', startsAt: now - 9e8 });
		expect(upcomingPlans(db, couple, now).map((p) => p.title)).toEqual([
			'Sunday call',
			'Vicky lands in Toulouse'
		]);
		expect(nextVisit(db, couple, now)?.title).toBe('Vicky lands in Toulouse');
		expect(upcomingPlans(db, otherCouple, now)).toEqual([]);
	});

	it("only deletes the couple's own plans", () => {
		const id = addPlan(db, couple, enzo, { kind: 'date', title: 'Dinner', startsAt: 1 });
		expect(deletePlan(db, otherCouple, id)).toBe(false);
		expect(deletePlan(db, couple, id)).toBe(true);
	});

	it('cleans titles', () => {
		expect(cleanTitle('  Vicky   arrives ')).toBe('Vicky arrives');
		expect(cleanTitle('   ')).toBeNull();
		expect(cleanTitle('x'.repeat(81))).toBeNull();
	});
});

describe('watch list', () => {
	it('keeps films to watch first, then watched ones', () => {
		const a = addFilm(db, couple, enzo, 'In the Mood for Love', 1);
		addFilm(db, couple, vicky, 'Amélie', 2);
		expect(setWatched(db, couple, a, true, 3)).toBe(true);
		expect(watchlist(db, couple).map((f) => [f.title, f.watchedAt])).toEqual([
			['Amélie', null],
			['In the Mood for Love', 3]
		]);
		expect(setWatched(db, otherCouple, a, false)).toBe(false);
		expect(removeFilm(db, otherCouple, a)).toBe(false);
		expect(removeFilm(db, couple, a)).toBe(true);
		expect(watchlist(db, couple)).toHaveLength(1);
	});
});

describe('free hours', () => {
	it('defaults to 9–23 and can be changed', () => {
		expect(freeHours(db, [enzo])[enzo]).toEqual({ from: 9, to: 23 });
		setFreeHours(db, enzo, { from: 18.5, to: 24 });
		expect(freeHours(db, [enzo, vicky])).toEqual({
			[enzo]: { from: 18.5, to: 24 },
			[vicky]: { from: 9, to: 23 }
		});
	});
	it('accepts whole and half hours only, in order', () => {
		expect(validFreeHours(8, 22.5)).toBe(true);
		expect(validFreeHours(22, 8)).toBe(false);
		expect(validFreeHours(8.25, 10)).toBe(false);
		expect(validFreeHours(-1, 10)).toBe(false);
	});
});

describe('editing plans and reviewing films', () => {
	it("changes only the couple's own plans, and lists past ones", () => {
		const id = addPlan(db, couple, enzo, { kind: 'call', title: 'Call', startsAt: 5_000 });
		expect(updatePlan(db, otherCouple, id, { kind: 'date', title: 'X', startsAt: 1 })).toBe(false);
		expect(
			updatePlan(db, couple, id, { kind: 'visit', title: 'Vicky lands', startsAt: 2_000 })
		).toBe(true);
		expect(pastPlans(db, couple, 3_000)).toEqual([
			expect.objectContaining({ kind: 'visit', title: 'Vicky lands', startsAt: 2_000 })
		]);
	});

	it('keeps one rating and note per person and film', () => {
		const film = addFilm(db, couple, enzo, 'Amélie');
		expect(setReview(db, couple, film, enzo, { rating: 5, note: ' Loved the music ' }, 1)).toBe(
			true
		);
		expect(setReview(db, couple, film, vicky, { rating: 9, note: 'x'.repeat(2000) }, 2)).toBe(true);
		expect(setReview(db, couple, film, enzo, { rating: 4, note: 'Loved it' }, 3)).toBe(true);
		expect(setReview(db, otherCouple, film, enzo, { rating: 1, note: '' })).toBe(false);
		const all = reviews(db, couple);
		expect(all.find((r) => r.userId === enzo)).toMatchObject({ rating: 4, note: 'Loved it' });
		expect(all.find((r) => r.userId === vicky)).toMatchObject({ rating: null });
		expect(all.find((r) => r.userId === vicky)?.note).toHaveLength(1000);
	});
});
