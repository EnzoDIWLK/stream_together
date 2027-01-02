import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { getSpace, signUp } from './accounts';
import { fileFingerprint } from '#lib/sync/fingerprint.js';
import { openDb, type Db } from './db';
import {
	canDelete,
	canWatch,
	checkUpload,
	deleteFilm,
	getFilm,
	isAdmin,
	libraryFilms,
	mediaDir,
	downloadHeader,
	filmFingerprint,
	parseRange,
	saveFilm,
	spaceFilms,
	sweepFilms
} from './films';

let db: Db;
let userId: string;
let coupleId: string;

const body = (bytes: Uint8Array) =>
	new ReadableStream<Uint8Array>({
		start(c) {
			c.enqueue(bytes);
			c.close();
		}
	});

beforeEach(async () => {
	process.env.MEDIA_PATH = mkdtempSync(join(tmpdir(), 'lamplight-media-'));
	db = openDb(':memory:');
	const r = await signUp(db, {
		email: 'enzo@example.com',
		password: 'a long enough password',
		name: 'Enzo',
		timeZone: 'UTC'
	});
	if (!r.ok) throw new Error('sign up');
	userId = r.userId;
	coupleId = getSpace(db, userId)?.id ?? '';
});

describe('film uploads', () => {
	it('checks type, size, quota and title before reading the file', () => {
		const ok = { filename: 'Amélie.mp4', size: 10, title: '', coupleId: null };
		expect(checkUpload(db, ok)).toMatchObject({ ok: true, mime: 'video/mp4', title: 'Amélie' });
		expect(checkUpload(db, { ...ok, filename: 'notes.txt' })).toEqual({
			ok: false,
			problem: 'type'
		});
		expect(checkUpload(db, { ...ok, size: 0 })).toEqual({ ok: false, problem: 'empty' });
		expect(checkUpload(db, { ...ok, size: 30 * 1024 ** 3 })).toEqual({
			ok: false,
			problem: 'too-large'
		});
		process.env.COUPLE_QUOTA_GB = '0.000000001';
		expect(checkUpload(db, { ...ok, size: 100, coupleId })).toEqual({
			ok: false,
			problem: 'quota'
		});
		delete process.env.COUPLE_QUOTA_GB;
	});

	it('streams a film to disk and serves it to the right people', async () => {
		const bytes = new TextEncoder().encode('0123456789');
		const film = await saveFilm(db, body(bytes), {
			size: 10,
			mime: 'video/mp4',
			ext: '.mp4',
			title: 'Shared',
			coupleId,
			userId
		});
		if ('problem' in film) throw new Error(film.problem);
		expect(spaceFilms(db, coupleId).map((f) => f.title)).toEqual(['Shared']);
		expect(libraryFilms(db)).toEqual([]);
		const stored = getFilm(db, film.id);
		expect(readFileSync(join(mediaDir(), stored?.file ?? '')).toString()).toBe('0123456789');
		expect(canWatch(film, { coupleId })).toBe(true);
		expect(canWatch(film, { coupleId: 'someone-else' })).toBe(false);
		expect(canWatch(film, null)).toBe(false);
		expect(canWatch(film, { coupleId }, (film.expiresAt ?? 0) + 1)).toBe(false);
		expect(canDelete(film, { coupleId, admin: false })).toBe(true);
		await deleteFilm(db, film.id);
		expect(readdirSync(mediaDir())).toEqual([]);
	});

	it('throws away a body that is not the announced size', async () => {
		const result = await saveFilm(db, body(new Uint8Array(5)), {
			size: 10,
			mime: 'video/mp4',
			ext: '.mp4',
			title: 'Short',
			coupleId: null,
			userId
		});
		expect(result).toEqual({ problem: 'incomplete' });
		expect(readdirSync(mediaDir())).toEqual([]);
	});

	it('sweeps expired shares and stray files', async () => {
		const film = await saveFilm(
			db,
			body(new Uint8Array(3)),
			{
				size: 3,
				mime: 'video/mp4',
				ext: '.mp4',
				title: 'Old',
				coupleId,
				userId
			},
			1_000
		);
		writeFileSync(join(mediaDir(), 'stray.mp4'), 'x');
		sweepFilms(db, 1_000 + 15 * 24 * 3600 * 1000);
		expect('id' in film ? getFilm(db, film.id) : null).toBeNull();
		expect(readdirSync(mediaDir())).toEqual([]);
	});

	it('knows admins and byte ranges', () => {
		process.env.ADMIN_EMAILS = 'Enzo@Example.com, other@x.com';
		expect(isAdmin('enzo@example.com')).toBe(true);
		expect(isAdmin('vicky@example.com')).toBe(false);
		delete process.env.ADMIN_EMAILS;
		expect(parseRange('bytes=0-', 100)).toEqual({ start: 0, end: 99 });
		expect(parseRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 });
		expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
		expect(parseRange('bytes=200-', 100)).toBe('invalid');
		expect(parseRange(null, 100)).toBeNull();
	});
});

describe('downloads', () => {
	it('saves a film under its title, whatever the characters', () => {
		expect(downloadHeader({ title: 'Spirited Away', file: 'abc.mp4' })).toBe(
			`attachment; filename="Spirited Away.mp4"; filename*=UTF-8''Spirited%20Away.mp4`
		);
		expect(downloadHeader({ title: '花样年华', file: 'abc.mkv' })).toBe(
			`attachment; filename="____.mkv"; filename*=UTF-8''%E8%8A%B1%E6%A0%B7%E5%B9%B4%E5%8D%8E.mkv`
		);
		// Nothing that ends the header early or isn't allowed in a file name.
		expect(downloadHeader({ title: 'A "b"\r\nX: 1/2?', file: 'abc.mp4' })).toBe(
			`attachment; filename="A b X 1 2.mp4"; filename*=UTF-8''A%20b%20X%201%202.mp4`
		);
		expect(downloadHeader({ title: '???', file: 'abc.mp4' })).toContain('filename="film.mp4"');
	});

	it('gives a film the fingerprint of its downloaded copy, small or large', async () => {
		for (const size of [5000, 4 * 1024 * 1024 + 123]) {
			const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31) % 251);
			writeFileSync(join(mediaDir(), 'copy.mp4'), bytes);
			expect(await filmFingerprint({ file: 'copy.mp4', size })).toBe(
				await fileFingerprint(new Blob([bytes]))
			);
		}
	});
});
