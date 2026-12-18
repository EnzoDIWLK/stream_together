import { describe, expect, it, vi } from 'vitest';
import { acceptInvite, createInvite, getSpace, signUp } from './accounts';
import { openDb } from './db';
import { listenerCount, notifyUsers, onUserChange, spaceChanged } from './space-events';

describe('space events', () => {
	it('tells only the people given, until they stop listening', () => {
		const mine = vi.fn();
		const other = vi.fn();
		const stop = onUserChange('a', mine);
		onUserChange('b', other);
		notifyUsers(['a']);
		expect(mine).toHaveBeenCalledOnce();
		expect(other).not.toHaveBeenCalled();
		stop();
		notifyUsers(['a']);
		expect(mine).toHaveBeenCalledOnce();
		expect(listenerCount('a')).toBe(0);
	});

	it('keeps telling the others when one listener fails', () => {
		const ok = vi.fn();
		onUserChange('c', () => {
			throw new Error('closed');
		});
		onUserChange('c', ok);
		notifyUsers(['c']);
		expect(ok).toHaveBeenCalledOnce();
	});

	it("reaches a page opened before its person joined their partner's space", async () => {
		const db = openDb(':memory:');
		const make = async (name: string) => {
			const r = await signUp(db, {
				email: `${name}@example.com`,
				password: 'a long enough password',
				name,
				timeZone: 'UTC'
			});
			if (!r.ok) throw new Error('sign up failed');
			return r.userId;
		};
		const enzo = await make('enzo');
		const vicky = await make('vicky');
		const vickyPage = vi.fn();
		onUserChange(vicky, vickyPage);
		const invite = createInvite(db, enzo);
		if (!invite || !acceptInvite(db, vicky, invite.code).ok) throw new Error('join failed');
		spaceChanged(getSpace(db, enzo)?.id ?? '', db);
		expect(vickyPage).toHaveBeenCalledOnce();
	});
});
