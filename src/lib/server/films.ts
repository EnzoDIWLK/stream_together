import {
	createReadStream,
	createWriteStream,
	mkdirSync,
	readdirSync,
	statSync,
	unlinkSync
} from 'node:fs';
import { open, rename, unlink } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { fingerprintOf } from '#lib/sync/fingerprint.js';
import type { Db } from './db';
import { newId } from './tokens';

/**
 * Films kept on the server, so nobody has to send the file around:
 * - the library, uploaded by an admin and open to everyone signed in;
 * - films one partner shares with the other, seen only in their space and removed after
 *   two weeks (or sooner, by either of them).
 */

const GB = 1024 ** 3;
const DAY = 24 * 3600 * 1000;

/** Largest single film. MAX_FILM_GB on the server, 20 GB by default. */
export const maxFilmBytes = () => Number(process.env.MAX_FILM_GB ?? 20) * GB;
/** Space each couple can use for shared films. COUPLE_QUOTA_GB, 20 GB by default. */
export const coupleQuotaBytes = () => Number(process.env.COUPLE_QUOTA_GB ?? 20) * GB;
/** How long a film shared between partners stays. */
const SHARE_DAYS = 14;

const FILM_TYPES: Record<string, string> = {
	'.mp4': 'video/mp4',
	'.m4v': 'video/mp4',
	'.webm': 'video/webm',
	'.mov': 'video/quicktime',
	'.mkv': 'video/x-matroska'
};

/** Where film files live: MEDIA_PATH, or a "media" folder next to the database. */
export function mediaDir(): string {
	const dir =
		process.env.MEDIA_PATH ??
		join(dirname(process.env.DATABASE_PATH ?? 'data/lamplight.db'), 'media');
	mkdirSync(dir, { recursive: true });
	return dir;
}

/** Admins are listed by email in ADMIN_EMAILS (comma separated). */
export function isAdmin(email: string | null | undefined): boolean {
	if (!email) return false;
	return (process.env.ADMIN_EMAILS ?? '')
		.split(',')
		.map((e) => e.trim().toLowerCase())
		.filter(Boolean)
		.includes(email.toLowerCase());
}

export interface Film {
	id: string;
	/** null for the library. */
	coupleId: string | null;
	title: string;
	mime: string;
	size: number;
	uploadedBy: string | null;
	createdAt: number;
	expiresAt: number | null;
}

const COLUMNS = `id, couple_id AS coupleId, title, mime, size, uploaded_by AS uploadedBy,
	created_at AS createdAt, expires_at AS expiresAt`;

export function libraryFilms(db: Db): Film[] {
	return db
		.prepare(`SELECT ${COLUMNS} FROM films WHERE couple_id IS NULL ORDER BY title COLLATE NOCASE`)
		.all() as unknown as Film[];
}

export function spaceFilms(db: Db, coupleId: string, now = Date.now()): Film[] {
	return db
		.prepare(
			`SELECT ${COLUMNS} FROM films WHERE couple_id = ? AND (expires_at IS NULL OR expires_at > ?)
			 ORDER BY created_at DESC`
		)
		.all(coupleId, now) as unknown as Film[];
}

export function spaceUsage(db: Db, coupleId: string, now = Date.now()): number {
	return spaceFilms(db, coupleId, now).reduce((sum, f) => sum + f.size, 0);
}

export function getFilm(db: Db, id: string): (Film & { file: string }) | null {
	const row = db.prepare(`SELECT ${COLUMNS}, file FROM films WHERE id = ?`).get(id) as unknown as
		(Film & { file: string }) | undefined;
	return row ?? null;
}

/** Library films: anyone signed in. Shared films: the two people of that space, until they expire. */
export function canWatch(film: Film, user: { coupleId: string | null } | null, now = Date.now()) {
	if (!user) return false;
	if (film.expiresAt !== null && film.expiresAt <= now) return false;
	return film.coupleId === null || film.coupleId === user.coupleId;
}

/** Admins delete library films; either partner deletes a film shared in their space. */
export function canDelete(film: Film, user: { coupleId: string | null; admin: boolean }) {
	return film.coupleId === null ? user.admin : film.coupleId === user.coupleId;
}

export type UploadProblem =
	'type' | 'too-large' | 'quota' | 'empty' | 'title' | 'incomplete' | 'corrupt' | 'gone';

function cleanFilmTitle(title: string, filename: string): string | null {
	const fallback = filename.replace(/\.[^.]+$/, '').replace(/[._]+/g, ' ');
	const value = (title.trim() || fallback.trim()).replace(/\s+/g, ' ');
	return value && value.length <= 120 ? value : null;
}

/** Checks an upload before reading its body. */
export function checkUpload(
	db: Db,
	input: {
		filename: string;
		size: number;
		title: string;
		coupleId: string | null;
		/** Space already promised to other unfinished uploads of the same couple. */
		pendingBytes?: number;
	},
	now = Date.now()
): { ok: true; mime: string; ext: string; title: string } | { ok: false; problem: UploadProblem } {
	const ext = extname(input.filename).toLowerCase();
	const mime = FILM_TYPES[ext];
	if (!mime) return { ok: false, problem: 'type' };
	if (!Number.isFinite(input.size) || input.size <= 0) return { ok: false, problem: 'empty' };
	if (input.size > maxFilmBytes()) return { ok: false, problem: 'too-large' };
	if (
		input.coupleId &&
		spaceUsage(db, input.coupleId, now) + (input.pendingBytes ?? 0) + input.size >
			coupleQuotaBytes()
	)
		return { ok: false, problem: 'quota' };
	const title = cleanFilmTitle(input.title, input.filename);
	if (!title) return { ok: false, problem: 'title' };
	return { ok: true, mime, ext, title };
}

/**
 * Streams an upload to disk (never into memory), then records it. The body must be exactly
 * the announced size; anything else is thrown away.
 */
export async function saveFilm(
	db: Db,
	body: WebReadableStream<Uint8Array> | ReadableStream<Uint8Array>,
	meta: {
		size: number;
		mime: string;
		ext: string;
		title: string;
		coupleId: string | null;
		userId: string;
	},
	now = Date.now()
): Promise<Film | { problem: UploadProblem }> {
	const id = newId();
	const file = `${id}${meta.ext}`;
	const dir = mediaDir();
	const partial = join(dir, `${file}.part`);
	let received = 0;
	const counter = new Transform({
		transform(chunk: Buffer, _enc, done) {
			received += chunk.length;
			if (received > meta.size) done(new Error('too-large'));
			else done(null, chunk);
		}
	});
	try {
		await pipeline(
			Readable.fromWeb(body as WebReadableStream<Uint8Array>),
			counter,
			createWriteStream(partial)
		);
	} catch {
		await unlink(partial).catch(() => undefined);
		return { problem: received > meta.size ? 'too-large' : 'incomplete' };
	}
	if (received !== meta.size) {
		await unlink(partial).catch(() => undefined);
		return { problem: 'incomplete' };
	}
	await rename(partial, join(dir, file));
	return recordFilm(db, { ...meta, id, file, size: received }, now);
}

/** Records a film whose file is already in the media folder. */
export function recordFilm(
	db: Db,
	meta: {
		id: string;
		file: string;
		size: number;
		mime: string;
		title: string;
		coupleId: string | null;
		userId: string;
	},
	now = Date.now()
): Film {
	const film: Film = {
		id: meta.id,
		coupleId: meta.coupleId,
		title: meta.title,
		mime: meta.mime,
		size: meta.size,
		uploadedBy: meta.userId,
		createdAt: now,
		expiresAt: meta.coupleId ? now + SHARE_DAYS * DAY : null
	};
	db.prepare(
		`INSERT INTO films (id, couple_id, title, file, mime, size, uploaded_by, created_at, expires_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
	).run(
		film.id,
		film.coupleId,
		film.title,
		meta.file,
		film.mime,
		film.size,
		film.uploadedBy,
		now,
		film.expiresAt
	);
	return film;
}

export async function deleteFilm(db: Db, id: string): Promise<void> {
	const film = getFilm(db, id);
	if (!film) return;
	db.prepare('DELETE FROM films WHERE id = ?').run(id);
	await unlink(join(mediaDir(), film.file)).catch(() => undefined);
}

/**
 * Removes expired shared films and any file no longer in the database (a deleted space, an
 * interrupted upload older than a day).
 */
export function sweepFilms(db: Db, now = Date.now()) {
	db.prepare('DELETE FROM films WHERE expires_at IS NOT NULL AND expires_at <= ?').run(now);
	const known = new Set(
		(db.prepare('SELECT file FROM films').all() as Array<{ file: string }>).map((r) => r.file)
	);
	const dir = mediaDir();
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		// Folders (unfinished uploads, the inbox) are looked after elsewhere.
		if (!entry.isFile() || known.has(entry.name)) continue;
		const name = entry.name;
		const path = join(dir, name);
		const old = now - statSync(path).mtimeMs > DAY;
		if (!name.endsWith('.part') || old) {
			try {
				unlinkSync(path);
			} catch {
				// Already gone.
			}
		}
	}
}

let lastSweep = 0;
/** Sweeps at most every ten minutes, from ordinary requests. */
export function sweepFilmsSometimes(db: Db, now = Date.now()) {
	if (now - lastSweep < 10 * 60 * 1000) return;
	lastSweep = now;
	sweepFilms(db, now);
}

/** Parses a single "bytes=start-end" range for a file of `size` bytes. */
export function parseRange(
	header: string | null,
	size: number
): { start: number; end: number } | null | 'invalid' {
	if (!header) return null;
	const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
	if (!match) return 'invalid';
	const [, a = '', b = ''] = match;
	let start: number;
	let end: number;
	if (a === '' && b === '') return 'invalid';
	if (a === '') {
		start = Math.max(0, size - Number(b));
		end = size - 1;
	} else {
		start = Number(a);
		end = b === '' ? size - 1 : Math.min(Number(b), size - 1);
	}
	if (start > end || start >= size) return 'invalid';
	return { start, end };
}

/**
 * Content-Disposition that saves a film under its title. The plain name is for old browsers;
 * filename* carries accents and Chinese characters.
 */
export function downloadHeader(film: { title: string; file: string }): string {
	const title = film.title
		// Characters that Windows, macOS or Linux don't allow in file names.
		.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
		.replace(/\s+/g, ' ')
		.replace(/^[. ]+|[. ]+$/g, '');
	const name = `${title || 'film'}${extname(film.file)}`;
	const plain = name.replace(/[^\x20-\x7e]/g, '_').replace(/%/g, '_');
	const encoded = encodeURIComponent(name.toWellFormed()).replace(
		/['()*]/g,
		(c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
	);
	return `attachment; filename="${plain}"; filename*=UTF-8''${encoded}`;
}

/** The fingerprint of a film's file, the same a browser computes for a downloaded copy. */
export async function filmFingerprint(film: { file: string; size: number }): Promise<string> {
	const handle = await open(join(mediaDir(), film.file), 'r');
	try {
		return await fingerprintOf(film.size, async (start, end) => {
			const bytes = new Uint8Array(end - start);
			await handle.read(bytes, 0, bytes.length, start);
			return bytes;
		});
	} finally {
		await handle.close();
	}
}

/** The film file as a web stream, whole or for a byte range. */
export function filmStream(file: string, range?: { start: number; end: number }): ReadableStream {
	const stream = createReadStream(join(mediaDir(), file), range);
	return Readable.toWeb(stream) as unknown as ReadableStream;
}
