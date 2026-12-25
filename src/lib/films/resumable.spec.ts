/* eslint-disable @typescript-eslint/require-await -- the fake server mirrors an async API */
import { describe, expect, it } from 'vitest';
import {
	sendFilm,
	TransferError,
	uploadKey,
	type SavedUpload,
	type Store,
	type Transport
} from './resumable';

const CHUNK = 4;

function memoryStore(): Store & { data: Map<string, SavedUpload> } {
	const data = new Map<string, SavedUpload>();
	return {
		data,
		get: (k) => data.get(k) ?? null,
		set: (k, v) => void data.set(k, v),
		remove: (k) => void data.delete(k),
		list: () => [...data.entries()]
	};
}

/** A fake server keeping pieces in memory. `fail` decides whether a given attempt fails. */
function fakeServer(fail: (index: number, attempt: number) => TransferError | null = () => null) {
	const uploads = new Map<string, { size: number; pieces: Map<number, string> }>();
	const attempts = new Map<number, number>();
	let inFlight = 0;
	let maxInFlight = 0;
	let started = 0;
	const transport: Transport = {
		async start({ size }) {
			started++;
			const id = `u${started}`;
			uploads.set(id, { size, pieces: new Map() });
			return { id, size, chunkSize: CHUNK, chunks: Math.ceil(size / CHUNK), received: [] };
		},
		async status(id) {
			const u = uploads.get(id);
			if (!u) return null;
			return {
				id,
				size: u.size,
				chunkSize: CHUNK,
				chunks: Math.ceil(u.size / CHUNK),
				received: [...u.pieces.keys()]
			};
		},
		async put(id, index, piece, _sha, onProgress) {
			const attempt = attempts.get(index) ?? 0;
			attempts.set(index, attempt + 1);
			inFlight++;
			maxInFlight = Math.max(maxInFlight, inFlight);
			await new Promise((r) => setTimeout(r, 1));
			inFlight--;
			const error = fail(index, attempt);
			if (error) throw error;
			onProgress(piece.size);
			uploads.get(id)?.pieces.set(index, await piece.text());
		},
		async finish(id) {
			const u = uploads.get(id);
			if (!u) return { problem: 'gone' };
			const missing: number[] = [];
			for (let i = 0; i < Math.ceil(u.size / CHUNK); i++) if (!u.pieces.has(i)) missing.push(i);
			return missing.length ? { problem: 'incomplete', missing } : { ok: true };
		},
		async cancel(id) {
			uploads.delete(id);
		}
	};
	const content = (id: string) => {
		const u = uploads.get(id);
		return u
			? [...u.pieces.entries()]
					.sort(([a], [b]) => a - b)
					.map(([, t]) => t)
					.join('')
			: '';
	};
	return {
		transport,
		content,
		attempts,
		get maxInFlight() {
			return maxInFlight;
		},
		get started() {
			return started;
		}
	};
}

const film = (text: string) => new File([text], 'film.mp4', { lastModified: 1 });
const noWait = async () => undefined;
const noHash = async () => null;

describe('sending a film in pieces', () => {
	it('sends every piece, several at once, and forgets the upload when done', async () => {
		const server = fakeServer();
		const store = memoryStore();
		const progress: number[] = [];
		const result = await sendFilm({
			file: film('abcdefghijklmnopqrstuvwxyz'),
			scope: 'space',
			title: 'Film',
			transport: server.transport,
			store,
			concurrency: 3,
			hash: noHash,
			wait: noWait,
			onProgress: (sent) => progress.push(sent)
		});
		expect(result).toEqual({ ok: true });
		expect(server.content('u1')).toBe('abcdefghijklmnopqrstuvwxyz');
		expect(server.maxInFlight).toBe(3);
		expect(progress.at(-1)).toBe(26);
		expect(store.data.size).toBe(0);
	});

	it('retries a piece that fails on the way', async () => {
		const server = fakeServer((index, attempt) =>
			index === 2 && attempt < 2 ? new TransferError('offline', true) : null
		);
		const result = await sendFilm({
			file: film('0123456789ab'),
			scope: 'space',
			title: '',
			transport: server.transport,
			store: memoryStore(),
			hash: noHash,
			wait: noWait
		});
		expect(result).toEqual({ ok: true });
		expect(server.attempts.get(2)).toBe(3);
		expect(server.content('u1')).toBe('0123456789ab');
	});

	it('pauses after too many failures, then continues from the pieces already sent', async () => {
		let online = false;
		const server = fakeServer((index) =>
			!online && index >= 2 ? new TransferError('offline', true) : null
		);
		const store = memoryStore();
		const file = film('0123456789abcdef');
		const first = await sendFilm({
			file,
			scope: 'library',
			title: 'Mine',
			transport: server.transport,
			store,
			concurrency: 1,
			attempts: 2,
			hash: noHash,
			wait: noWait
		});
		expect(first).toEqual({ ok: false, problem: 'offline', resumable: true });
		expect(store.get(uploadKey('library', file))).toMatchObject({ id: 'u1', percent: 50 });

		online = true;
		const sentBefore = new Map(server.attempts);
		const second = await sendFilm({
			file,
			scope: 'library',
			title: 'ignored, the first title is kept',
			transport: server.transport,
			store,
			hash: noHash,
			wait: noWait
		});
		expect(second).toEqual({ ok: true });
		// Same upload, and pieces 0 and 1 weren't sent again.
		expect(server.started).toBe(1);
		expect(server.attempts.get(0)).toBe(sentBefore.get(0));
		expect(server.attempts.get(1)).toBe(sentBefore.get(1));
		expect(server.content('u1')).toBe('0123456789abcdef');
	});

	it('stops at once on a problem that retrying will not fix', async () => {
		const server = fakeServer(() => new TransferError('gone', false));
		const store = memoryStore();
		const result = await sendFilm({
			file: film('0123456789'),
			scope: 'space',
			title: '',
			transport: server.transport,
			store,
			hash: noHash,
			wait: noWait
		});
		expect(result).toEqual({ ok: false, problem: 'gone', resumable: false });
		expect(store.data.size).toBe(0);
	});

	it('starts over when the server no longer has the earlier upload', async () => {
		const server = fakeServer();
		const store = memoryStore();
		const file = film('abcdefgh');
		store.set(uploadKey('space', file), {
			id: 'expired',
			scope: 'space',
			name: 'film.mp4',
			size: 8,
			lastModified: 1,
			title: 'Old',
			percent: 50
		});
		const result = await sendFilm({
			file,
			scope: 'space',
			title: 'New',
			transport: server.transport,
			store,
			hash: noHash,
			wait: noWait
		});
		expect(result).toEqual({ ok: true });
		expect(server.content('u1')).toBe('abcdefgh');
	});

	it('can be stopped, keeping what was sent', async () => {
		const server = fakeServer();
		const stop = new AbortController();
		const store = memoryStore();
		const file = film('0123456789abcdef');
		const result = await sendFilm({
			file,
			scope: 'space',
			title: '',
			transport: server.transport,
			store,
			concurrency: 1,
			hash: noHash,
			wait: noWait,
			onProgress: (sent) => {
				if (sent >= 8) stop.abort();
			},
			signal: stop.signal
		});
		expect(result).toEqual({ ok: false, problem: 'cancelled', resumable: true });
		expect(store.get(uploadKey('space', file))).not.toBeNull();
	});
});
