import { describe, expect, it } from 'vitest';
import {
	formatHour,
	hoursAhead,
	localHour,
	localTime,
	partOfDay,
	skyFor,
	toLocalInput,
	sharedHours,
	sharedHoursAround,
	utcOffsetMinutes,
	zonedTimeToUtc
} from './dual-time';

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

describe('sharedHoursAround', () => {
	it('finds the evening overlap between Toulouse and Beijing', () => {
		// Both free 18–23 in their own time; Beijing 7 h ahead: 18–23 there is 11–16 here.
		expect(sharedHoursAround({ from: 18, to: 23 }, { from: 18, to: 23 }, 7)).toEqual([]);
		// I'm free 9–23, they are free 9–24: their 9–24 is my 2–17.
		expect(sharedHoursAround({ from: 9, to: 23 }, { from: 9, to: 24 }, 7)).toEqual([
			{ from: 9, to: 17 }
		]);
	});
	it('finds overlaps that cross midnight', () => {
		// They are 10 h behind and free 14–20 their time: that's 24–30, i.e. my 0–6 next day.
		expect(sharedHoursAround({ from: 0, to: 8 }, { from: 14, to: 20 }, -10)).toEqual([
			{ from: 0, to: 6 }
		]);
	});
});

describe('formatHour', () => {
	it('writes hours as a clock', () => {
		expect(formatHour(9)).toBe('09:00');
		expect(formatHour(21.5)).toBe('21:30');
		expect(formatHour(25)).toBe('01:00');
		expect(formatHour(-1)).toBe('23:00');
	});
});

describe('zonedTimeToUtc', () => {
	it('reads a wall-clock time in the given time zone', () => {
		expect(zonedTimeToUtc('2027-01-20T18:30', 'Asia/Shanghai')).toBe(
			Date.parse('2027-01-20T10:30:00Z')
		);
		expect(zonedTimeToUtc('2027-07-01T09:00', 'Europe/Paris')).toBe(
			Date.parse('2027-07-01T07:00:00Z')
		);
	});
	it('handles the day daylight saving time starts', () => {
		expect(zonedTimeToUtc('2027-03-28T12:00', 'Europe/Paris')).toBe(
			Date.parse('2027-03-28T10:00:00Z')
		);
	});
	it('rejects unreadable values', () => {
		expect(zonedTimeToUtc('tomorrow', 'UTC')).toBeNull();
	});
});

describe('localHour, partOfDay and skyFor', () => {
	it('reads the local hour and names the time of day', () => {
		expect(localHour(winter, 'Asia/Shanghai')).toBeCloseTo(19 + 40 / 60);
		expect(partOfDay(12.5)).toBe('lunchtime');
		expect(partOfDay(19.6)).toBe('evening');
		expect(partOfDay(2)).toBe('night');
		expect(skyFor(12)).toBe('day');
		expect(skyFor(19.6)).toBe('evening');
		expect(skyFor(23)).toBe('night');
	});
});

describe('toLocalInput', () => {
	it('is the inverse of zonedTimeToUtc', () => {
		const at = zonedTimeToUtc('2027-03-28T12:00', 'Europe/Paris') ?? 0;
		expect(toLocalInput(at, 'Europe/Paris')).toBe('2027-03-28T12:00');
		expect(toLocalInput(at, 'Asia/Shanghai')).toBe('2027-03-28T18:00');
	});
});
