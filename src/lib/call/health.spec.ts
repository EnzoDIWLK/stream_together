import { describe, expect, it } from 'vitest';
import { nextAction, type LinkHealth } from './health';

const T = 1_000_000;
const link = (over: Partial<LinkHealth> = {}): LinkHealth => ({
	state: 'connected',
	stable: true,
	since: T,
	lastIceRestart: 0,
	lastRebuild: 0,
	rebuilds: 0,
	missingSince: null,
	...over
});

describe('keeping a call connection healthy', () => {
	it('leaves a working connection alone', () => {
		expect(nextAction(link(), T + 60_000)).toBe('none');
	});

	it('restarts the network path after a few seconds disconnected, not at once', () => {
		const dropped = link({ state: 'disconnected' });
		expect(nextAction(dropped, T + 1_000)).toBe('none');
		expect(nextAction(dropped, T + 3_500)).toBe('restart-ice');
		// Not again straight away.
		expect(nextAction({ ...dropped, lastIceRestart: T + 3_500 }, T + 6_000)).toBe('none');
		expect(nextAction({ ...dropped, lastIceRestart: T + 3_500 }, T + 12_000)).toBe('restart-ice');
	});

	it('restarts at once when the connection failed', () => {
		expect(nextAction(link({ state: 'failed' }), T + 100)).toBe('restart-ice');
	});

	it('rebuilds a connection that stays down, waiting longer each time it does not help', () => {
		const down = link({ state: 'failed', lastIceRestart: T + 19_000 });
		expect(nextAction(down, T + 21_000)).toBe('rebuild');
		const again = { ...down, rebuilds: 1, lastRebuild: T + 10_000 };
		expect(nextAction(again, T + 21_000)).toBe('none');
		expect(nextAction(again, T + 26_000)).toBe('rebuild');
	});

	it('rebuilds a negotiation stuck half-way (a message lost on the way)', () => {
		const stuck = link({ state: 'connecting', stable: false });
		expect(nextAction(stuck, T + 10_000)).toBe('none');
		expect(nextAction(stuck, T + 16_000)).toBe('rebuild');
	});

	it('keeps a working call when the other person only drops off the site connection', () => {
		expect(nextAction(link({ missingSince: T }), T + 60_000)).toBe('none');
	});

	it('closes a dead connection to someone who left, after a short grace', () => {
		const gone = link({ state: 'disconnected', missingSince: T });
		expect(nextAction(gone, T + 5_000)).toBe('none');
		expect(nextAction(gone, T + 11_000)).toBe('close');
	});
});
