/**
 * Sends a film in pieces, several at once, retrying each piece that fails and continuing an
 * interrupted upload where it stopped (see src/lib/server/uploads.ts for the server side).
 * The network and storage are passed in, so the logic can be tested without a browser.
 */

interface UploadStatus {
	id: string;
	size: number;
	chunkSize: number;
	chunks: number;
	received: number[];
}

/** A piece that didn't go through. `retryable` problems are worth trying again. */
export class TransferError extends Error {
	constructor(
		readonly problem: string,
		readonly retryable: boolean
	) {
		super(problem);
	}
}

export interface Transport {
	start(input: {
		scope: string;
		name: string;
		size: number;
		title: string;
	}): Promise<UploadStatus | { problem: string }>;
	/** null when the server no longer has this upload. */
	status(id: string): Promise<UploadStatus | null>;
	put(
		id: string,
		index: number,
		piece: Blob,
		sha256: string | null,
		onProgress: (loaded: number) => void,
		signal: AbortSignal
	): Promise<void>;
	finish(id: string): Promise<{ ok: true } | { problem: string; missing?: number[] }>;
	cancel(id: string): Promise<void>;
}

/** What is remembered about an unfinished upload, to offer to continue it later. */
export interface SavedUpload {
	id: string;
	scope: string;
	name: string;
	size: number;
	lastModified: number;
	title: string;
	percent: number;
}

export interface Store {
	get(key: string): SavedUpload | null;
	set(key: string, value: SavedUpload): void;
	remove(key: string): void;
	list(): Array<[string, SavedUpload]>;
}

export type UploadResult =
	| { ok: true }
	| {
			ok: false;
			problem: string;
			/** The pieces sent so far are kept: choosing the same file continues from there. */
			resumable: boolean;
	  };

/** Waits before retry number `attempt` (0-based): 1, 2, 4, 8, 15, 30 seconds. */
const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000, 30000];

const KEY_PREFIX = 'lamplight-upload:';

/** The same file chosen again (same name, size and date) continues the same upload. */
export function uploadKey(
	scope: string,
	file: { name: string; size: number; lastModified: number }
) {
	return `${KEY_PREFIX}${scope}:${file.name}:${file.size}:${file.lastModified}`;
}

export async function sendFilm(options: {
	file: File;
	scope: string;
	title: string;
	transport: Transport;
	store: Store;
	/** Pieces sent at the same time. */
	concurrency?: number;
	/** Attempts per piece before pausing the upload. */
	attempts?: number;
	signal?: AbortSignal;
	onProgress?: (sent: number, total: number) => void;
	hash?: (piece: Blob) => Promise<string | null>;
	wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}): Promise<UploadResult> {
	const {
		file,
		scope,
		transport,
		store,
		concurrency = 4,
		attempts = BACKOFF_MS.length + 1,
		onProgress = () => undefined,
		hash = sha256Hex,
		wait = sleep
	} = options;
	const outer = options.signal ?? new AbortController().signal;
	const key = uploadKey(scope, file);

	// Continue an earlier upload of this file, if the server still has it.
	let status: UploadStatus | null = null;
	let title = options.title;
	const saved = store.get(key);
	if (saved) {
		status = await transport.status(saved.id).catch(() => null);
		if (status && status.size !== file.size) status = null;
		if (status) title = saved.title;
		else store.remove(key);
	}
	if (!status) {
		const started = await transport
			.start({ scope, name: file.name, size: file.size, title })
			.catch(() => ({ problem: 'offline' }));
		if ('problem' in started) {
			return { ok: false, problem: started.problem, resumable: false };
		}
		status = started;
	}
	const { id, chunkSize, chunks } = status;
	const remember = (percent: number) =>
		store.set(key, {
			id,
			scope,
			name: file.name,
			size: file.size,
			lastModified: file.lastModified,
			title,
			percent
		});

	const pieceSize = (index: number) => Math.min(chunkSize, file.size - index * chunkSize);
	const done = new Set(status.received);
	let sent = [...done].reduce((sum, i) => sum + pieceSize(i), 0);
	const inFlight = new Map<number, number>();
	const report = () => {
		let partial = 0;
		for (const loaded of inFlight.values()) partial += loaded;
		onProgress(Math.min(file.size, sent + partial), file.size);
	};
	remember(Math.floor((sent / file.size) * 100));
	report();

	// Stop every worker at the first problem that retrying won't fix, or when cancelled.
	const stop = new AbortController();
	const onOuterAbort = () => stop.abort();
	outer.addEventListener('abort', onOuterAbort);
	let failure: { problem: string; resumable: boolean } | null = null;

	async function sendPiece(index: number) {
		const start = index * chunkSize;
		const piece = file.slice(start, start + pieceSize(index));
		const digest = await hash(piece).catch(() => null);
		for (let attempt = 0; ; attempt++) {
			if (stop.signal.aborted) return;
			try {
				await transport.put(
					id,
					index,
					piece,
					digest,
					(loaded) => {
						inFlight.set(index, loaded);
						report();
					},
					stop.signal
				);
				inFlight.delete(index);
				done.add(index);
				sent += piece.size;
				remember(Math.floor((sent / file.size) * 100));
				report();
				return;
			} catch (e) {
				inFlight.delete(index);
				report();
				if (stop.signal.aborted) return;
				const error = e instanceof TransferError ? e : new TransferError('offline', true);
				if (!error.retryable || attempt + 1 >= attempts) {
					failure ??= { problem: error.problem, resumable: error.retryable };
					stop.abort();
					return;
				}
				await wait(BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? 30000, stop.signal);
			}
		}
	}

	async function sendAll(indices: number[]) {
		const queue = [...indices];
		const worker = async () => {
			for (let index = queue.shift(); index !== undefined; index = queue.shift()) {
				if (stop.signal.aborted) return;
				await sendPiece(index);
			}
		};
		await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
	}

	try {
		const missing = (have: Set<number>) =>
			Array.from({ length: chunks }, (_, i) => i).filter((i) => !have.has(i));
		await sendAll(missing(done));
		// The server is the judge of what arrived; send anything it says is missing once more.
		for (let round = 0; round < 2 && !failure && !outer.aborted; round++) {
			const finished = await transport
				.finish(id)
				.catch(() => ({ problem: 'offline', missing: undefined }));
			if ('ok' in finished) {
				store.remove(key);
				onProgress(file.size, file.size);
				return { ok: true };
			}
			if (finished.problem === 'incomplete' && finished.missing?.length) {
				for (const i of finished.missing) done.delete(i);
				sent = [...done].reduce((sum, i) => sum + pieceSize(i), 0);
				await sendAll(finished.missing);
				continue;
			}
			const resumable = finished.problem === 'offline';
			if (!resumable) store.remove(key);
			return { ok: false, problem: finished.problem, resumable };
		}
		if (outer.aborted) return { ok: false, problem: 'cancelled', resumable: true };
		const result = failure ?? { problem: 'incomplete', resumable: true };
		if (!result.resumable) store.remove(key);
		return { ok: false, ...result };
	} finally {
		outer.removeEventListener('abort', onOuterAbort);
	}
}

/** SHA-256 of a piece as hex, so the server can tell a piece damaged on the way. */
async function sha256Hex(piece: Blob): Promise<string | null> {
	if (!globalThis.crypto?.subtle) return null;
	const digest = await crypto.subtle.digest('SHA-256', await piece.arrayBuffer());
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal.aborted) return resolve();
		const timer = setTimeout(done, ms);
		function done() {
			clearTimeout(timer);
			signal.removeEventListener('abort', done);
			resolve();
		}
		signal.addEventListener('abort', done);
	});
}

/** Unfinished uploads remembered in this browser (localStorage, when it is available). */
export const browserStore: Store = {
	get(key) {
		try {
			const raw = localStorage.getItem(key);
			return raw ? (JSON.parse(raw) as SavedUpload) : null;
		} catch {
			return null;
		}
	},
	set(key, value) {
		try {
			localStorage.setItem(key, JSON.stringify(value));
		} catch {
			// Private mode or full: the upload still works, it just can't be resumed later.
		}
	},
	remove(key) {
		try {
			localStorage.removeItem(key);
		} catch {
			// Nothing to do.
		}
	},
	list() {
		const out: Array<[string, SavedUpload]> = [];
		try {
			for (let i = 0; i < localStorage.length; i++) {
				const key = localStorage.key(i);
				if (!key?.startsWith(KEY_PREFIX)) continue;
				const value = browserStore.get(key);
				if (value) out.push([key, value]);
			}
		} catch {
			// No storage.
		}
		return out;
	}
};

async function problemOf(response: Response, fallback: string): Promise<string> {
	try {
		return ((await response.json()) as { problem?: string }).problem ?? fallback;
	} catch {
		return fallback;
	}
}

/** Server errors, timeouts and "too many requests" are worth retrying; the rest isn't. */
const retryableStatus = (status: number) =>
	status === 0 || status === 408 || status === 429 || status >= 500;

/** The site's /films/uploads endpoints. Pieces go through XHR, which reports upload progress. */
export const httpTransport: Transport = {
	async start(input) {
		const response = await fetch('/films/uploads', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(input)
		});
		if (response.ok) return (await response.json()) as UploadStatus;
		return {
			problem: await problemOf(
				response,
				retryableStatus(response.status) ? 'offline' : 'incomplete'
			)
		};
	},
	async status(id) {
		const response = await fetch(`/films/uploads/${encodeURIComponent(id)}`);
		if (response.status === 404) return null;
		if (!response.ok) throw new Error(String(response.status));
		return (await response.json()) as UploadStatus;
	},
	put(id, index, piece, sha256, onProgress, signal) {
		return new Promise((resolve, reject) => {
			const xhr = new XMLHttpRequest();
			xhr.open('PUT', `/films/uploads/${encodeURIComponent(id)}/${index}`);
			xhr.setRequestHeader('content-type', 'application/octet-stream');
			if (sha256) xhr.setRequestHeader('x-chunk-sha256', sha256);
			xhr.upload.onprogress = (e) => onProgress(e.loaded);
			const abort = () => xhr.abort();
			signal.addEventListener('abort', abort);
			const settle = () => signal.removeEventListener('abort', abort);
			xhr.onload = () => {
				settle();
				if (xhr.status >= 200 && xhr.status < 300) return resolve();
				let problem = 'incomplete';
				try {
					problem = (JSON.parse(xhr.responseText) as { problem?: string }).problem ?? problem;
				} catch {
					// Not JSON.
				}
				// A piece damaged on the way is simply sent again.
				reject(new TransferError(problem, retryableStatus(xhr.status) || problem === 'corrupt'));
			};
			xhr.onerror = xhr.ontimeout = () => {
				settle();
				reject(new TransferError('offline', true));
			};
			xhr.onabort = () => {
				settle();
				reject(new TransferError('cancelled', false));
			};
			xhr.send(piece);
		});
	},
	async finish(id) {
		const response = await fetch(`/films/uploads/${encodeURIComponent(id)}`, { method: 'POST' });
		if (response.ok) return { ok: true };
		if (retryableStatus(response.status)) return { problem: 'offline' };
		try {
			const body = (await response.json()) as { problem?: string; missing?: number[] };
			return { problem: body.problem ?? 'incomplete', missing: body.missing };
		} catch {
			return { problem: 'incomplete' };
		}
	},
	async cancel(id) {
		await fetch(`/films/uploads/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(
			() => undefined
		);
	}
};
