import { describe, expect, it } from 'vitest';
import { compareFilms, dHash, fileFingerprint, hamming, type FilmPrint } from './fingerprint';

/** A 9×8 RGBA image from a brightness function. */
function image(brightness: (x: number, y: number) => number): Uint8ClampedArray {
	const data = new Uint8ClampedArray(9 * 8 * 4);
	for (let y = 0; y < 8; y++)
		for (let x = 0; x < 9; x++) {
			const v = brightness(x, y);
			data.set([v, v, v, 255], (y * 9 + x) * 4);
		}
	return data;
}

describe('fileFingerprint', () => {
	it('is equal for identical files and different when content differs, even at the same size', async () => {
		const a = new Uint8Array(5 * 1024 * 1024).fill(7);
		const b = a.slice();
		b[2_621_000] = 8; // one byte in the middle sample
		const fa = await fileFingerprint(new Blob([a]));
		expect(await fileFingerprint(new Blob([a.slice()]))).toBe(fa);
		expect(await fileFingerprint(new Blob([b]))).not.toBe(fa);
		expect(fa).toMatch(/^5242880:[0-9a-f]{64}$/);
	});
	it('hashes small files completely', async () => {
		const small = await fileFingerprint(new Blob(['hello']));
		expect(small).not.toBe(await fileFingerprint(new Blob(['hellp'])));
	});
});

describe('dHash and hamming', () => {
	it('gives similar hashes for the same picture at a different brightness', () => {
		const scene = (x: number, y: number) => ((x * 37 + y * 91) % 200) + 20;
		const original = dHash(image(scene));
		const brighter = dHash(image((x, y) => Math.min(255, scene(x, y) + 30)));
		expect(hamming(original, brighter)).toBeLessThanOrEqual(4);
	});
	it('gives distant hashes for different pictures', () => {
		const a = dHash(image((x) => x * 25));
		const b = dHash(image((x) => 255 - x * 25));
		expect(hamming(a, b)).toBeGreaterThan(40);
	});
	it('hashes a flat image to zeros', () => {
		expect(dHash(image(() => 0))).toBe('0000000000000000');
	});
});

describe('compareFilms', () => {
	const base: FilmPrint = { duration: 7_084, checking: false, fingerprint: null, frames: null };
	const frames = [
		'a1b2c3d4e5f60718',
		'1122334455667788',
		'f0e0d0c0b0a09080',
		'0f1e2d3c4b5a6978',
		'9988776655443322'
	];
	const other = [
		'5e4d3c2b1a090f8e',
		'eeddccbbaa998877',
		'0f1f2f3f4f5f6f7f',
		'f0e1d2c3b4a59687',
		'6677889900aabbcc'
	];

	it('recognises the exact same file', () => {
		expect(compareFilms({ ...base, fingerprint: '1:ab' }, { ...base, fingerprint: '1:ab' })).toBe(
			'same-file'
		);
	});
	it('rejects a different length before anything else', () => {
		expect(compareFilms(base, { ...base, duration: 5_400 })).toBe('different-length');
	});
	it('waits while either side is still checking', () => {
		expect(compareFilms({ ...base, checking: true }, base)).toBe('checking');
	});
	it('accepts the same film in a different file', () => {
		const close = frames.map((f, i) => (i === 2 ? 'ffffffffffffffff' : f.slice(0, 15) + '0'));
		expect(compareFilms({ ...base, frames }, { ...base, fingerprint: '2:cd', frames: close })).toBe(
			'same-film'
		);
	});
	it('rejects two different films of the same length', () => {
		expect(compareFilms({ ...base, frames }, { ...base, frames: other })).toBe('different');
	});
	it('says unknown when pictures could not be read', () => {
		expect(compareFilms({ ...base, frames }, base)).toBe('unknown');
	});
});
