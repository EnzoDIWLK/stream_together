import { describe, expect, it, vi } from 'vitest';
import { listenerCount, onSpaceChange, spaceChanged } from './space-events';

describe('space events', () => {
	it('tells only the pages of that space, until they stop listening', () => {
		const mine = vi.fn();
		const other = vi.fn();
		const stop = onSpaceChange('a', mine);
		onSpaceChange('b', other);
		spaceChanged('a');
		expect(mine).toHaveBeenCalledOnce();
		expect(other).not.toHaveBeenCalled();
		stop();
		spaceChanged('a');
		expect(mine).toHaveBeenCalledOnce();
		expect(listenerCount('a')).toBe(0);
	});

	it('keeps telling the others when one listener fails', () => {
		const ok = vi.fn();
		onSpaceChange('c', () => {
			throw new Error('closed');
		});
		onSpaceChange('c', ok);
		spaceChanged('c');
		expect(ok).toHaveBeenCalledOnce();
	});
});
