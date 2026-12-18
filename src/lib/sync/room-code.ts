const WORDS_A = [
	'amber',
	'quiet',
	'warm',
	'velvet',
	'linen',
	'late',
	'soft',
	'golden',
	'little',
	'slow'
];
const WORDS_B = [
	'lamp',
	'couch',
	'window',
	'blanket',
	'teapot',
	'evening',
	'cinema',
	'moon',
	'garden',
	'harbour'
];
const ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

/**
 * A friendly but hard-to-guess room code such as "amber-window-k7m2qx9p".
 * The 8 random characters (40 bits) make guessing someone's room impractical.
 */
export function newRoomCode(
	bytes: Uint8Array = crypto.getRandomValues(new Uint8Array(10))
): string {
	const b = (i: number) => bytes[i] ?? 0;
	const a = WORDS_A[b(0) % WORDS_A.length];
	const n = WORDS_B[b(1) % WORDS_B.length];
	let tail = '';
	for (let i = 2; i < 10; i++) tail += ALPHABET[b(i) % ALPHABET.length];
	return `${a}-${n}-${tail}`;
}

/** Normalises what someone typed or pasted (a code or a full room link) into a room code. */
export function parseRoomCode(input: string): string | null {
	const code = input.trim().toLowerCase().split('/').filter(Boolean).at(-1) ?? '';
	return /^[a-z0-9-]{4,40}$/.test(code) ? code : null;
}
