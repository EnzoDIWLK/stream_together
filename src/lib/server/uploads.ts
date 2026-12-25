import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Db } from './db';
import { checkUpload, mediaDir, recordFilm, type Film, type UploadProblem } from './films';
import { newId } from './tokens';

/**
 * Resumable film uploads. The browser sends the file in pieces ("chunks"), several at a time,
 * and retries any piece that fails. Each piece is written straight to its place in the file,
 * so they can arrive in any order and nothing is joined at the end. If the connection drops or
 * the tab closes, the upload continues later from the pieces the server already has.
 *
 *   POST   /films/uploads             start: name, size, title, scope
 *   GET    /films/uploads/[id]        which pieces have arrived
 *   PUT    /films/uploads/[id]/[n]    one piece (with its SHA-256, checked)
 *   POST   /films/uploads/[id]        finish: check every piece is there, add the film
 *   DELETE /films/uploads/[id]        give up
 */

const DAY = 24 * 3600 * 1000;
/** Unfinished uploads are kept this long after their last piece, so they can be resumed. */
const KEEP_UNFINISHED_MS = 2 * DAY;

/** Size of one piece: 8 MB. UPLOAD_CHUNK_KB changes it (the tests use small pieces). */
export const chunkBytes = () => Number(process.env.UPLOAD_CHUNK_KB ?? 8 * 1024) * 1024;

interface Session {
	id: string;
	userId: string;
	coupleId: string | null;
	filename: string;
	title: string;
	mime: string;
	ext: string;
	size: number;
	chunkSize: number;
	chunks: number;
	received: number[];
	createdAt: number;
	updatedAt: number;
}

/** What the browser needs to continue an upload. */
export interface UploadStatus {
	id: string;
	size: number;
	chunkSize: number;
	chunks: number;
	received: number[];
}

const status = (s: Session): UploadStatus => ({
	id: s.id,
	size: s.size,
	chunkSize: s.chunkSize,
	chunks: s.chunks,
	received: [...s.received].sort((a, b) => a - b)
});

function uploadsDir(): string {
	const dir = join(mediaDir(), 'uploads');
	mkdirSync(dir, { recursive: true });
	return dir;
}

const metaPath = (id: string) => join(uploadsDir(), `${id}.json`);
const dataPath = (id: string) => join(uploadsDir(), `${id}.data`);

async function load(id: string): Promise<Session | null> {
	if (!/^[A-Za-z0-9_-]{10,64}$/.test(id)) return null;
	try {
		return JSON.parse(await readFile(metaPath(id), 'utf8')) as Session;
	} catch {
		return null;
	}
}

async function save(session: Session): Promise<void> {
	const tmp = `${metaPath(session.id)}.tmp`;
	await writeFile(tmp, JSON.stringify(session));
	await rename(tmp, metaPath(session.id));
}

/** Updates to one upload's record happen one after the other, even with pieces in parallel. */
const queues = new Map<string, Promise<unknown>>();
function serially<T>(id: string, task: () => Promise<T>): Promise<T> {
	const next = (queues.get(id) ?? Promise.resolve()).then(task);
	const tail = next.catch(() => undefined);
	queues.set(id, tail);
	void tail.then(() => {
		if (queues.get(id) === tail) queues.delete(id);
	});
	return next;
}

function allSessions(): Session[] {
	const out: Session[] = [];
	for (const name of readdirSync(uploadsDir())) {
		if (!name.endsWith('.json')) continue;
		try {
			out.push(JSON.parse(readFileSync(join(uploadsDir(), name), 'utf8')) as Session);
		} catch {
			// Half-written or removed meanwhile.
		}
	}
	return out;
}

/** Space promised to this couple's other unfinished uploads. */
function pendingBytes(coupleId: string | null, except?: string): number {
	if (!coupleId) return 0;
	return allSessions()
		.filter((s) => s.coupleId === coupleId && s.id !== except)
		.reduce((sum, s) => sum + s.size, 0);
}

export async function startUpload(
	db: Db,
	input: {
		userId: string;
		coupleId: string | null;
		filename: string;
		size: number;
		title: string;
	},
	now = Date.now()
): Promise<UploadStatus | { problem: UploadProblem }> {
	const check = checkUpload(db, { ...input, pendingBytes: pendingBytes(input.coupleId) }, now);
	if (!check.ok) return { problem: check.problem };
	const chunkSize = chunkBytes();
	const session: Session = {
		id: newId(),
		userId: input.userId,
		coupleId: input.coupleId,
		filename: input.filename,
		title: check.title,
		mime: check.mime,
		ext: check.ext,
		size: input.size,
		chunkSize,
		chunks: Math.ceil(input.size / chunkSize),
		received: [],
		createdAt: now,
		updatedAt: now
	};
	// An empty file of the final size; each piece is written into its place.
	const file = await open(dataPath(session.id), 'w');
	try {
		await file.truncate(session.size);
	} finally {
		await file.close();
	}
	await save(session);
	return status(session);
}

/** The upload, if it exists and belongs to this person. */
export async function findUpload(id: string, userId: string): Promise<Session | null> {
	const session = await load(id);
	return session && session.userId === userId ? session : null;
}

export const uploadStatus = status;

/**
 * Writes piece `index`. `body` is the whole piece; it must have exactly the expected length,
 * and match `sha256` (hex) when given. Sending the same piece twice is harmless.
 */
export async function writeChunk(
	session: Session,
	index: number,
	body: Uint8Array,
	sha256: string | null,
	now = Date.now()
): Promise<UploadStatus | { problem: UploadProblem }> {
	if (!Number.isInteger(index) || index < 0 || index >= session.chunks)
		return { problem: 'incomplete' };
	const start = index * session.chunkSize;
	const expected = Math.min(session.chunkSize, session.size - start);
	if (body.byteLength !== expected) return { problem: 'incomplete' };
	if (sha256 && createHash('sha256').update(body).digest('hex') !== sha256.toLowerCase())
		return { problem: 'corrupt' };

	let file;
	try {
		file = await open(dataPath(session.id), 'r+');
	} catch {
		return { problem: 'gone' };
	}
	try {
		await file.write(body, 0, body.byteLength, start);
	} finally {
		await file.close();
	}
	return serially(session.id, async () => {
		const current = await load(session.id);
		if (!current) return { problem: 'gone' as const };
		if (!current.received.includes(index)) current.received.push(index);
		current.updatedAt = now;
		await save(current);
		return status(current);
	});
}

/** Checks that every piece arrived, then adds the film. */
export async function finishUpload(
	db: Db,
	session: Session,
	now = Date.now()
): Promise<Film | { problem: UploadProblem; missing?: number[] }> {
	return serially(session.id, async () => {
		const current = await load(session.id);
		if (!current) return { problem: 'gone' as const };
		const have = new Set(current.received);
		const missing: number[] = [];
		for (let i = 0; i < current.chunks; i++) if (!have.has(i)) missing.push(i);
		if (missing.length) return { problem: 'incomplete' as const, missing };
		let size: number;
		try {
			size = statSync(dataPath(current.id)).size;
		} catch {
			return { problem: 'gone' as const };
		}
		if (size !== current.size) return { problem: 'incomplete' as const };
		// Space may have filled up while uploading.
		const check = checkUpload(
			db,
			{
				filename: current.filename,
				size: current.size,
				title: current.title,
				coupleId: current.coupleId,
				pendingBytes: pendingBytes(current.coupleId, current.id)
			},
			now
		);
		if (!check.ok) return { problem: check.problem };

		const id = newId();
		const file = `${id}${current.ext}`;
		await rename(dataPath(current.id), join(mediaDir(), file));
		await rm(metaPath(current.id), { force: true });
		return recordFilm(
			db,
			{
				id,
				file,
				size: current.size,
				mime: current.mime,
				title: current.title,
				coupleId: current.coupleId,
				userId: current.userId
			},
			now
		);
	});
}

export async function cancelUpload(session: Session): Promise<void> {
	await serially(session.id, async () => {
		await rm(dataPath(session.id), { force: true });
		await rm(metaPath(session.id), { force: true });
	});
}

/** Removes uploads nobody has continued for two days. */
export async function sweepUploads(now = Date.now()): Promise<void> {
	const dir = uploadsDir();
	const live = new Set<string>();
	for (const session of allSessions()) {
		if (now - session.updatedAt > KEEP_UNFINISHED_MS) await cancelUpload(session);
		else live.add(session.id);
	}
	// Data files left without a record (a crash between the two writes).
	for (const name of readdirSync(dir)) {
		const id = name.replace(/\.(data|json\.tmp)$/, '');
		if (id !== name && !live.has(id) && now - statSync(join(dir, name)).mtimeMs > DAY) {
			await rm(join(dir, name), { force: true });
		}
	}
}
