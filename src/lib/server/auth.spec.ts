import { expect, it } from 'vitest';
import { safeNext } from './auth';

it('only redirects within the site after signing in', () => {
	expect(safeNext('/space/invite')).toBe('/space/invite');
	expect(safeNext('https://evil.example')).toBe('/space');
	expect(safeNext('//evil.example')).toBe('/space');
	expect(safeNext('/\\evil.example')).toBe('/space');
	expect(safeNext(null)).toBe('/space');
});
