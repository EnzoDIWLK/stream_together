import { describe, expect, it } from 'vitest';
import { hoursAhead, localTime, sharedHours, utcOffsetMinutes } from './dual-time';

// 18 December 2026, 11:40 UTC: winter time in France
const winter = new Date('2026-12-18T11:40:00Z');
// 18 June 2026, 11:40 UTC: summer time in France
const summer = new Date('2026-06-18T11:40:00Z');

describe('localTime', () => {
	it('shows each person their own clock', () => {
		expect(localTime(winter, 'Europe/Paris')).toBe('12:40');
		expect(localTime(winter, 'Asia/Shanghai')).toBe('19:40');
	});
});

describe('utcOffsetMinutes', () => {
	it('reads offsets including daylight saving time', () => {
		expect(utcOffsetMinutes(winter, 'Europe/Paris')).toBe(60);
		expect(utcOffsetMinutes(summer, 'Europe/Paris')).toBe(120);
		expect(utcOffsetMinutes(winter, 'UTC')).toBe(0);
		expect(utcOffsetMinutes(winter, 'America/St_Johns')).toBe(-210);
	});
});

describe('hoursAhead', () => {
	it('is 7 hours from Toulouse to Beijing in winter and 6 in summer', () => {
		expect(hoursAhead(winter, 'Europe/Paris', 'Asia/Shanghai')).toBe(7);
		expect(hoursAhead(summer, 'Europe/Paris', 'Asia/Shanghai')).toBe(6);
		expect(hoursAhead(winter, 'Asia/Shanghai', 'Europe/Paris')).toBe(-7);
	});
});

describe('sharedHours', () => {
	it('finds the overlap in my local time', () => {
		// I'm free 12–23, they're free 19–23 their time, 7 h ahead → 12–16 for me
		expect(sharedHours({ from: 12, to: 23 }, { from: 19, to: 23 }, 7)).toEqual({
			from: 12,
			to: 16
		});
	});
	it('returns null when there is no overlap', () => {
		expect(sharedHours({ from: 18, to: 22 }, { from: 9, to: 12 }, 7)).toBeNull();
	});
});
