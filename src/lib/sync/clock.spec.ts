import { describe, expect, it } from 'vitest';
import { estimateClock, leadTime } from './clock';

describe('estimateClock', () => {
	it('picks the fastest round trip and its midpoint', () => {
		// Server clock is 5 000 ms ahead of ours.
		const samples = [
			{ sent: 0, server: 5_150, received: 300 }, // slow, asymmetric
			{ sent: 1_000, server: 6_040, received: 1_080 }, // fastest: rtt 80
			{ sent: 2_000, server: 7_100, received: 2_200 }
		];
		expect(estimateClock(samples)).toEqual({ offset: 5_000, rtt: 80 });
	});

	it('returns null with no usable sample', () => {
		expect(estimateClock([])).toBeNull();
		expect(estimateClock([{ sent: 10, server: 0, received: 5 }])).toBeNull();
	});
});

describe('leadTime', () => {
	it('never schedules sooner than 300 ms or later than 2 s', () => {
		expect(leadTime(10)).toBe(300);
		expect(leadTime(250)).toBe(650);
		expect(leadTime(5_000)).toBe(2_000);
	});
});
