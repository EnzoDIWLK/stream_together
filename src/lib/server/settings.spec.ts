import { beforeEach, describe, expect, it } from 'vitest';
import { acceptInvite, createInvite, getSpace, signIn, signUp } from './accounts';
import { openDb, type Db } from './db';
import { createSession, validateSession } from './sessions';
import { changePassword, deleteAccount, exportData, importData, updateProfile } from './settings';
import { addFilm, addPlan, reviews, setReview, watchlist } from './together';

let db: Db;
const PASSWORD = 'a long enough password';

async function account(name: string, timeZone = 'Europe/Paris') {
	const result = await signUp(db, {
		email: `${name}@example.com`,
		password: PASSWORD,
		name,
		timeZone
	});
	if (!result.ok) throw new Error(result.errors.join());
	return result.userId;
}

async function pair() {
	const enzo = await account('enzo');
	const vicky = await account('vicky', 'Asia/Shanghai');
	const invite = createInvite(db, enzo);
	if (!invite || !acceptInvite(db, vicky, invite.code).ok) throw new Error('join failed');
	return { enzo, vicky, space: getSpace(db, enzo)?.id ?? '' };
}

beforeEach(() => {
	db = openDb(':memory:');
});

describe('profile', () => {
	it('changes name and time zone, refusing bad values', async () => {
		const enzo = await account('enzo');
		expect(updateProfile(db, enzo, { name: '  Enzo  D ', timeZone: 'Asia/Shanghai' })).toEqual([]);
		expect(getSpace(db, enzo)?.me).toMatchObject({ name: 'Enzo D', timeZone: 'Asia/Shanghai' });
		expect(updateProfile(db, enzo, { name: ' ', timeZone: 'Mars/Base' })).toEqual([
			'name-missing',
			'time-zone-invalid'
		]);
		expect(getSpace(db, enzo)?.me.name).toBe('Enzo D');
	});
});

describe('password', () => {
	it('needs the current password and signs out the other sessions only', async () => {
		const enzo = await account('enzo');
		const here = createSession(db, enzo).token;
		const phone = createSession(db, enzo).token;
		expect(await changePassword(db, enzo, 'wrong password', 'brand new secret', here)).toBe(
			'current-wrong'
		);
		expect(await changePassword(db, enzo, PASSWORD, 'short', here)).toBe('password-short');
		expect(await changePassword(db, enzo, PASSWORD, 'brand new secret', here)).toBeNull();
		expect(validateSession(db, here)).not.toBeNull();
		expect(validateSession(db, phone)).toBeNull();
		expect(await signIn(db, 'enzo@example.com', 'brand new secret')).toBe(enzo);
		expect(await signIn(db, 'enzo@example.com', PASSWORD)).toBeNull();
	});
});

describe('export', () => {
	it('contains the account and the shared space, without secrets', async () => {
		const { enzo, vicky, space } = await pair();
		addPlan(db, space, vicky, {
			kind: 'visit',
			title: 'Vicky lands',
			startsAt: Date.UTC(2027, 0, 24)
		});
		addFilm(db, space, enzo, 'Amélie');
		const data = exportData(db, enzo, Date.UTC(2026, 11, 19));
		expect(data?.account).toMatchObject({ name: 'enzo', email: 'enzo@example.com' });
		expect(data?.space?.partner?.name).toBe('vicky');
		expect(data?.plans).toEqual([
			expect.objectContaining({
				title: 'Vicky lands',
				addedBy: 'vicky',
				startsAt: '2027-01-24T00:00:00.000Z'
			})
		]);
		expect(data?.watchList[0]).toMatchObject({ title: 'Amélie', addedBy: 'enzo', watchedAt: null });
		const text = JSON.stringify(data);
		expect(text).not.toContain('scrypt');
		expect(text).not.toContain(enzo);
	});
});

describe('deleting the account', () => {
	it('needs the password', async () => {
		const enzo = await account('enzo');
		expect(await deleteAccount(db, enzo, 'wrong password')).toBe(false);
		expect(getSpace(db, enzo)).not.toBeNull();
	});

	it('leaves the partner their space and what you shared', async () => {
		const { enzo, vicky, space } = await pair();
		addFilm(db, space, enzo, 'Amélie');
		createSession(db, enzo);
		expect(await deleteAccount(db, enzo, PASSWORD)).toEqual({ partnerSpace: space });
		expect(await signIn(db, 'enzo@example.com', PASSWORD)).toBeNull();
		const left = getSpace(db, vicky);
		expect(left?.id).toBe(space);
		expect(left?.partner).toBeNull();
		expect(watchlist(db, space)).toEqual([
			expect.objectContaining({ title: 'Amélie', addedBy: null })
		]);
	});

	it('deletes the space when nobody is left in it', async () => {
		const enzo = await account('enzo');
		const space = getSpace(db, enzo)?.id ?? '';
		addFilm(db, space, enzo, 'Amélie');
		expect(await deleteAccount(db, enzo, PASSWORD)).toEqual({ partnerSpace: null });
		expect(db.prepare('SELECT COUNT(*) AS n FROM couples').get()).toEqual({ n: 0 });
		expect(db.prepare('SELECT COUNT(*) AS n FROM watchlist').get()).toEqual({ n: 0 });
	});
});

describe('importing a data file', () => {
	it('adds what the file has, matching people by name, and skips what is already there', async () => {
		const { enzo, vicky, space } = await pair();
		addFilm(db, space, enzo, 'Amélie');
		addPlan(db, space, vicky, {
			kind: 'call',
			title: 'Sunday call',
			startsAt: Date.UTC(2027, 0, 3, 13)
		});
		const file = {
			account: { name: 'enzo', freeHours: { from: 18, to: 24 } },
			plans: [
				{
					kind: 'call',
					title: 'Sunday call',
					startsAt: '2027-01-03T13:00:00.000Z',
					addedBy: 'vicky'
				},
				{
					kind: 'visit',
					title: 'Vicky lands',
					startsAt: '2027-01-24T14:40:00.000Z',
					addedBy: 'vicky'
				},
				{ kind: 'party', title: 'Not a kind', startsAt: '2027-01-24T14:40:00.000Z' },
				{ kind: 'date', title: 'No date' }
			],
			watchList: [
				{ title: 'amélie', addedBy: 'enzo' },
				{ title: 'Spirited Away', addedBy: 'someone else', watchedAt: '2026-12-01T20:00:00.000Z' },
				{ title: '' }
			]
		};
		expect(importData(db, enzo, file)).toEqual({ plansAdded: 1, filmsAdded: 1, skipped: 2 });
		expect(watchlist(db, space).find((f) => f.title === 'Spirited Away')).toMatchObject({
			addedBy: null,
			watchedAt: Date.parse('2026-12-01T20:00:00.000Z')
		});
		const data = exportData(db, enzo);
		expect(data?.plans.find((p) => p.title === 'Vicky lands')?.addedBy).toBe('vicky');
		expect(data?.account.freeHours).toEqual({ from: 18, to: 24 });
		// Importing the same file again adds nothing.
		expect(importData(db, enzo, file)).toEqual({ plansAdded: 0, filmsAdded: 0, skipped: 4 });
	});

	it('round-trips an export into a new account', async () => {
		const { enzo, space } = await pair();
		addFilm(db, space, enzo, 'Amélie');
		addPlan(db, space, enzo, {
			kind: 'date',
			title: 'Dinner',
			startsAt: Date.UTC(2027, 1, 14, 19)
		});
		const file = JSON.parse(JSON.stringify(exportData(db, enzo))) as unknown;
		const mia = await account('mia');
		expect(importData(db, mia, file)).toEqual({ plansAdded: 1, filmsAdded: 1, skipped: 0 });
	});

	it('refuses files that are not a Gongchanjuan export', async () => {
		const enzo = await account('enzo');
		expect(importData(db, enzo, null)).toBeNull();
		expect(importData(db, enzo, [1, 2])).toBeNull();
		expect(importData(db, enzo, { account: {}, plans: 'x', watchList: [] })).toBeNull();
	});
});

describe('ratings and notes in the data file', () => {
	it('are exported and come back on upload', async () => {
		const { enzo, space } = await pair();
		const film = addFilm(db, space, enzo, 'Amélie');
		setReview(db, space, film, enzo, { rating: 5, note: 'The music' });
		const file = JSON.parse(JSON.stringify(exportData(db, enzo))) as unknown;
		expect(JSON.stringify(file)).toContain('"by":"enzo","rating":5,"note":"The music"');
		const mia = await account('enzo2');
		db.prepare('UPDATE users SET name = ? WHERE id = ?').run('enzo', mia);
		importData(db, mia, file);
		const miaSpace = getSpace(db, mia)?.id ?? '';
		expect(reviews(db, miaSpace)).toEqual([
			expect.objectContaining({ userId: mia, rating: 5, note: 'The music' })
		]);
	});
});
