/**
 * Checks that both people opened the same film.
 *
 * 1. File fingerprint: SHA-256 over the file size and three 1 MiB samples (start, middle, end).
 *    Identical fingerprints mean the same file; it takes milliseconds even for a 4 GB film.
 * 2. Picture fingerprints: a 64-bit difference hash (dHash) of the picture at fixed moments.
 *    The same film re-encoded or at another resolution still matches; a different film doesn't.
 */

const SAMPLE_BYTES = 1024 * 1024;

/** Where in the film the pictures are compared (fractions of its length). */
export const FRAME_POSITIONS = [0.12, 0.31, 0.5, 0.69, 0.88] as const;

/** Two picture fingerprints closer than this (bits out of 64) show the same image. */
const SAME_PICTURE_BITS = 12;

function toHex(bytes: ArrayBuffer): string {
	return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** "size:sha256" for a local file. */
export const fileFingerprint = (file: Blob): Promise<string> =>
	fingerprintOf(file.size, (start, end) => file.slice(start, end).arrayBuffer());

/**
 * The same fingerprint for a film read any other way: `read` returns bytes start (included) to
 * end (excluded). The server uses it, so a downloaded copy matches the film it came from.
 */
export async function fingerprintOf(
	size: number,
	read: (start: number, end: number) => Promise<BlobPart>
): Promise<string> {
	const parts: BlobPart[] = [String(size)];
	if (size <= SAMPLE_BYTES * 3) {
		parts.push(await read(0, size));
	} else {
		const middle = Math.floor(size / 2 - SAMPLE_BYTES / 2);
		for (const start of [0, middle, size - SAMPLE_BYTES]) {
			parts.push(await read(start, start + SAMPLE_BYTES));
		}
	}
	const digest = await crypto.subtle.digest('SHA-256', await new Blob(parts).arrayBuffer());
	return `${size}:${toHex(digest)}`;
}

/**
 * Difference hash of a 9×8 RGBA image: for each row, is each pixel brighter than its right
 * neighbour? 64 bits, returned as 16 hex characters. A flat image (all black) gives all zeros.
 */
export function dHash(rgba: ArrayLike<number>): string {
	const gray = (x: number, y: number) => {
		const i = (y * 9 + x) * 4;
		return 0.299 * (rgba[i] ?? 0) + 0.587 * (rgba[i + 1] ?? 0) + 0.114 * (rgba[i + 2] ?? 0);
	};
	let hex = '';
	for (let y = 0; y < 8; y++) {
		for (let half = 0; half < 2; half++) {
			let nibble = 0;
			for (let b = 0; b < 4; b++) {
				const x = half * 4 + b;
				nibble = (nibble << 1) | (gray(x, y) > gray(x + 1, y) ? 1 : 0);
			}
			hex += nibble.toString(16);
		}
	}
	return hex;
}

/** Number of differing bits between two 16-character hashes. */
export function hamming(a: string, b: string): number {
	let bits = 0;
	for (let i = 0; i < Math.min(a.length, b.length); i++) {
		let x = parseInt(a[i] ?? '0', 16) ^ parseInt(b[i] ?? '0', 16);
		while (x) {
			bits += x & 1;
			x >>= 1;
		}
	}
	return bits;
}

export interface FilmPrint {
	duration: number | null;
	/** True while this side is still computing its fingerprints. */
	checking: boolean;
	fingerprint: string | null;
	frames: string[] | null;
}

export type FilmMatch =
	'checking' | 'same-file' | 'same-film' | 'different-length' | 'different' | 'unknown';

/** Same length, within container rounding. */
function sameLength(a: number, b: number): boolean {
	return Math.abs(a - b) <= 1.5;
}

/** Compares this side's film with the partner's. */
export function compareFilms(mine: FilmPrint, theirs: FilmPrint): FilmMatch {
	if (!mine.duration || !theirs.duration)
		return mine.checking || theirs.checking ? 'checking' : 'unknown';
	if (!sameLength(mine.duration, theirs.duration)) return 'different-length';
	if (mine.fingerprint && mine.fingerprint === theirs.fingerprint) return 'same-file';
	if (mine.checking || theirs.checking) return 'checking';
	if (!mine.frames || !theirs.frames) return 'unknown';

	// Compare only moments where both pictures have detail (a black frame hashes to zeros).
	const flat = '0'.repeat(16);
	const pairs: Array<[string, string]> = [];
	mine.frames.forEach((a, i) => {
		const b = theirs.frames?.[i];
		if (b && a !== flat && b !== flat) pairs.push([a, b]);
	});
	if (pairs.length < 3) return 'unknown';
	const matching = pairs.filter(([a, b]) => hamming(a, b) <= SAME_PICTURE_BITS).length;
	// One moment may differ (a logo, a subtitle burnt into one copy).
	return matching >= Math.max(3, pairs.length - 1) ? 'same-film' : 'different';
}
