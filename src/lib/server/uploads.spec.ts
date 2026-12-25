import { mkdtempSync, readFileSync, readdirSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getSpace, signUp } from './accounts';
import { openDb, type Db } from './db';
import { getFilm, libraryFilms, mediaDir, spaceFilms } from './films';
import {
	cancelUpload,
	findUpload,
	finishUpload,
	startUpload,
	sweepUploads,
	writeChunk
} from './uploads';

let db: Db;
let userId: string;
let coupleId: string;

const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7) % 251);
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

beforeEach(async () => {
	process.env.MEDIA_PATH = mkdtempSync(join(tmpdir(), 'lamplight-uploads-'));
	process.env.UPLOAD_CHUNK_KB = '1';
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

async function start(size: number, scope: 'library' | 'space' = 'library') {
	const started = await startUpload(db, {
		userId,
		coupleId: scope === 'space' ? coupleId : null,
		filename: 'Film.mp4',
		size,
		title: 'A film'
	});
	if ('problem' in started) throw new Error(started.problem);
	const session = await findUpload(started.id, userId);
	if (!session) throw new Error('no session');
	return { started, session };
}

describe('resumable uploads', () => {
	it('accepts pieces in any order, twice, and adds the film with the exact bytes', async () => {
		const film = bytes(2500); // pieces of 1024, 1024 and 452 bytes
		const { started, session } = await start(film.length);
		expect(started).toMatchObject({ chunks: 3, chunkSize: 1024, received: [] });

		const piece = (i: number) => film.subarray(i * 1024, Math.min(film.length, (i + 1) * 1024));
		for (const i of [2, 0, 0]) {
			expect(await writeChunk(session, i, piece(i), sha(piece(i)))).not.toHaveProperty('problem');
		}
		// Not finished: piece 1 is missing, and the server says so.
		expect(await finishUpload(db, session)).toEqual({ problem: 'incomplete', missing: [1] });
		const status = await writeChunk(session, 1, piece(1), null);
		expect(status).toMatchObject({ received: [0, 1, 2] });

		const result = await finishUpload(db, session);
		if ('problem' in result) throw new Error(result.problem);
		expect(libraryFilms(db).map((f) => f.title)).toEqual(['A film']);
		const stored = getFilm(db, result.id);
		expect(readFileSync(join(mediaDir(), stored?.file ?? ''))).toEqual(Buffer.from(film));
		// Nothing left behind in the uploads folder.
		expect(readdirSync(join(mediaDir(), 'uploads'))).toEqual([]);
	});

	it('refuses a piece of the wrong length, outside the file, or damaged on the way', async () => {
		const film = bytes(2000);
		const { session } = await start(film.length);
		expect(await writeChunk(session, 0, film.subarray(0, 1000), null)).toEqual({
			problem: 'incomplete'
		});
		expect(await writeChunk(session, 5, film.subarray(0, 1024), null)).toEqual({
			problem: 'incomplete'
		});
		expect(await writeChunk(session, 0, film.subarray(0, 1024), sha(bytes(3)))).toEqual({
			problem: 'corrupt'
		});
	});

	it('handles many pieces arriving at the same time', async () => {
		const film = bytes(10 * 1024);
		const { session } = await start(film.length);
		await Promise.all(
			Array.from({ length: 10 }, (_, i) =>
				writeChunk(session, i, film.subarray(i * 1024, (i + 1) * 1024), null)
			)
		);
		expect((await findUpload(session.id, userId))?.received.sort((a, b) => a - b)).toEqual([
			0, 1, 2, 3, 4, 5, 6, 7, 8, 9
		]);
		expect(await finishUpload(db, session)).not.toHaveProperty('problem');
	});

	it('belongs only to the person who started it', async () => {
		const { session } = await start(100);
		expect(await findUpload(session.id, 'someone-else')).toBeNull();
		expect(await findUpload('../../etc/passwd', userId)).toBeNull();
	});

	it('counts unfinished uploads against the space quota', async () => {
		process.env.COUPLE_QUOTA_GB = String(3000 / 1024 ** 3);
		try {
			await start(2000, 'space');
			const second = await startUpload(db, {
				userId,
				coupleId,
				filename: 'Other.mp4',
				size: 2000,
				title: ''
			});
			expect(second).toEqual({ problem: 'quota' });
		} finally {
			delete process.env.COUPLE_QUOTA_GB;
		}
	});

	it('shares a finished upload with the partner for two weeks', async () => {
		const film = bytes(10);
		const { session } = await start(film.length, 'space');
		await writeChunk(session, 0, film, null);
		const result = await finishUpload(db, session, 1_000_000);
		if ('problem' in result) throw new Error(result.problem);
		expect(result.expiresAt).toBe(1_000_000 + 14 * 24 * 3600 * 1000);
		expect(spaceFilms(db, coupleId, 1_000_000)).toHaveLength(1);
	});

	it('can be cancelled, and is removed after two days without news', async () => {
		const { session } = await start(100);
		await cancelUpload(session);
		expect(await findUpload(session.id, userId)).toBeNull();

		const old = await start(100);
		const now = Date.now();
		await sweepUploads(now + 1000);
		expect(await findUpload(old.session.id, userId)).not.toBeNull();
		await sweepUploads(now + 3 * 24 * 3600 * 1000);
		expect(await findUpload(old.session.id, userId)).toBeNull();
		// A data file left without its record is cleaned up too.
		const dir = join(mediaDir(), 'uploads');
		const orphan = await start(50);
		const { rmSync } = await import('node:fs');
		rmSync(join(dir, `${orphan.session.id}.json`));
		const past = new Date(now - 2 * 24 * 3600 * 1000);
		utimesSync(join(dir, `${orphan.session.id}.data`), past, past);
		await sweepUploads(now);
		expect(readdirSync(dir)).toEqual([]);
	});
});
