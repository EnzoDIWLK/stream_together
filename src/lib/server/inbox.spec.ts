import { existsSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { signUp } from './accounts';
import { openDb, type Db } from './db';
import { getFilm, libraryFilms, mediaDir } from './films';
import { importFromInbox, inboxDir, inboxFiles } from './inbox';

let db: Db;
let userId: string;
const MINUTE = 60 * 1000;

beforeEach(async () => {
	process.env.MEDIA_PATH = mkdtempSync(join(tmpdir(), 'lamplight-inbox-'));
	delete process.env.FILM_INBOX_PATH;
	db = openDb(':memory:');
	const r = await signUp(db, {
		email: 'admin@example.com',
		password: 'a long enough password',
		name: 'Admin',
		timeZone: 'UTC'
	});
	if (!r.ok) throw new Error('sign up');
	userId = r.userId;
});

/** A file in the inbox, last changed `ago` ms before now. */
function drop(name: string, content = 'film bytes', ago = 5 * MINUTE) {
	const path = join(inboxDir(), name);
	writeFileSync(path, content);
	const when = new Date(Date.now() - ago);
	utimesSync(path, when, when);
	return path;
}

describe('the inbox folder', () => {
	it('lists films, skipping other files and other tools’ work in progress', () => {
		drop('Amélie.mp4');
		drop('notes.txt');
		drop('.Big.mkv.Xy12ab');
		drop('Big.mkv.filepart');
		drop('Copying.mov', 'x', 1000);
		expect(inboxFiles()).toEqual([
			{ name: 'Amélie.mp4', size: 10, arriving: false },
			{ name: 'Copying.mov', size: 1, arriving: true }
		]);
	});

	it('moves a film into the library', async () => {
		const path = drop('In_the.Mood_for_Love.mp4', 'some film');
		const film = await importFromInbox(db, { name: 'In_the.Mood_for_Love.mp4', title: '', userId });
		if ('problem' in film) throw new Error(film.problem);
		expect(film.title).toBe('In the Mood for Love');
		expect(libraryFilms(db)).toHaveLength(1);
		expect(existsSync(path)).toBe(false);
		const stored = getFilm(db, film.id);
		expect(readFileSync(join(mediaDir(), stored?.file ?? ''), 'utf8')).toBe('some film');
	});

	it('waits for a file still being copied, and refuses names outside the folder', async () => {
		drop('Copying.mp4', 'x', 1000);
		expect(await importFromInbox(db, { name: 'Copying.mp4', title: '', userId })).toEqual({
			problem: 'arriving'
		});
		expect(await importFromInbox(db, { name: '../lamplight.db', title: '', userId })).toEqual({
			problem: 'gone'
		});
		expect(libraryFilms(db)).toEqual([]);
	});

	it('uses FILM_INBOX_PATH when it is set', () => {
		process.env.FILM_INBOX_PATH = mkdtempSync(join(tmpdir(), 'lamplight-inbox-mount-'));
		drop('Mounted.mp4');
		expect(inboxFiles().map((f) => f.name)).toEqual(['Mounted.mp4']);
		expect(inboxDir()).toBe(process.env.FILM_INBOX_PATH);
	});
});
