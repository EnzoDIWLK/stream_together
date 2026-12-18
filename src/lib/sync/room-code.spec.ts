import { describe, expect, it } from 'vitest';
import { newRoomCode, parseRoomCode } from './room-code';

describe('newRoomCode', () => {
	it('builds two words and eight random characters', () => {
		const code = newRoomCode(new Uint8Array([0, 2, 0, 1, 2, 3, 4, 5, 6, 7]));
		expect(code).toBe('amber-window-abcdefgh');
	});
	it('produces valid, different codes by default', () => {
		const a = newRoomCode();
		expect(a).toMatch(/^[a-z]+-[a-z]+-[a-z2-9]{8}$/);
		expect(newRoomCode()).not.toBe(a);
	});
});

describe('parseRoomCode', () => {
	it('accepts a code or a pasted link', () => {
		expect(parseRoomCode(' G-Amber-Window-k7m2qx9p ')).toBe('g-amber-window-k7m2qx9p');
		expect(parseRoomCode('https://lamplight.example/zh/room/g-amber-window-k7m2qx9p/')).toBe(
			'g-amber-window-k7m2qx9p'
		);
	});
	it('rejects anything else', () => {
		expect(parseRoomCode('')).toBeNull();
		expect(parseRoomCode('hello world')).toBeNull();
	});
});
