import { describe, expect, it } from 'vitest';
import { localSunHours, skyAt, sunTimes } from './sun';

const near = (hours: number, h: number, m: number) =>
	expect(Math.abs(hours - (h + m / 60))).toBeLessThan(0.17);

describe('sunrise and sunset', () => {
	const winter = new Date('2026-12-19T12:00:00Z');
	it('match published times for Paris and Shanghai in December', () => {
		const paris = localSunHours(winter, 'Europe/Paris', 'real');
		const shanghai = localSunHours(winter, 'Asia/Shanghai', 'real');
		if (typeof paris === 'string' || typeof shanghai === 'string') throw new Error('polar');
		near(paris.rise, 8, 41);
		near(paris.set, 16, 56);
		near(shanghai.rise, 6, 47);
		near(shanghai.set, 16, 55);
	});
	it('know polar night and midnight sun', () => {
		expect(sunTimes(Date.parse('2026-12-21T12:00:00Z'), 69.65, 18.96)).toBe('night');
		expect(sunTimes(Date.parse('2026-06-21T12:00:00Z'), 69.65, 18.96)).toBe('day');
	});
	it('use 6:00 and 18:00 in simple mode, or for zones without a city', () => {
		expect(localSunHours(winter, 'Europe/Paris', 'simple')).toEqual({ rise: 6, set: 18 });
		expect(localSunHours(winter, 'UTC', 'real')).toEqual({ rise: 6, set: 18 });
	});
});

describe('skyAt', () => {
	const sun = { rise: 8, set: 17 };
	it('puts the sun on its arc in daytime and the moon at night', () => {
		expect(skyAt(12.5, sun)).toMatchObject({ light: 1, sun: 0.5, moon: null });
		expect(skyAt(23, sun)).toMatchObject({ light: 0, sun: null });
		expect(skyAt(23, sun).moon).toBeCloseTo(6 / 15);
	});
	it('glows at sunset', () => {
		expect(skyAt(17, sun).glow).toBe(1);
		expect(skyAt(12, sun).glow).toBe(0);
	});
});
