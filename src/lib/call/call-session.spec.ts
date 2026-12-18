import { describe, expect, it } from 'vitest';
import { mediaProblem } from './call-session.svelte';

describe('mediaProblem', () => {
	const err = (name: string) => Object.assign(new Error(name), { name });
	it('explains each camera failure', () => {
		expect(mediaProblem(err('NotAllowedError'), true)).toBe('blocked');
		expect(mediaProblem(err('NotFoundError'), true)).toBe('not-found');
		expect(mediaProblem(err('NotReadableError'), true)).toBe('in-use');
		expect(mediaProblem(err('TypeError'), true)).toBe('other');
	});
	it('spots a page that is not on HTTPS or localhost', () => {
		expect(mediaProblem(err('NotAllowedError'), false)).toBe('insecure');
	});
});
