import { expect, it } from 'vitest';
import { formatPosition } from './format';

it('formats film positions', () => {
	expect(formatPosition(0)).toBe('0:00');
	expect(formatPosition(2530.9)).toBe('42:10');
	expect(formatPosition(7084)).toBe('1:58:04');
	expect(formatPosition(Number.NaN)).toBe('0:00');
});
