/**
 * Helpers for showing two people's local times side by side.
 * Pure functions on top of Intl, so they work the same in the browser and on the server.
 */

/** "HH:MM" (24 h) for a moment in a given IANA time zone, e.g. "Asia/Shanghai". */
export function localTime(date: Date, timeZone: string): string {
	return new Intl.DateTimeFormat('en-GB', {
		timeZone,
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).format(date);
}

/** UTC offset of a time zone at a given moment, in minutes (Paris in winter → 60). */
export function utcOffsetMinutes(date: Date, timeZone: string): number {
	const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
		.formatToParts(date)
		.find((p) => p.type === 'timeZoneName')?.value;
	// "GMT" alone means UTC; otherwise "GMT+08:00" or "GMT-03:30"
	const match = /GMT([+-])(\d{2}):(\d{2})/.exec(part ?? '');
	if (!match) return 0;
	const [, sign, hh, mm] = match;
	const minutes = Number(hh) * 60 + Number(mm);
	return sign === '-' ? -minutes : minutes;
}

/** How many hours `other` is ahead of `mine` at that moment (negative when behind). */
export function hoursAhead(date: Date, mine: string, other: string): number {
	return (utcOffsetMinutes(date, other) - utcOffsetMinutes(date, mine)) / 60;
}

export interface HourRange {
	/** Start hour, 0–24, in that person's local time. */
	from: number;
	/** End hour, 0–24, in that person's local time (exclusive). */
	to: number;
}

/**
 * The hours when both people are free, expressed in *my* local time.
 * `theirs` is given in their local time and shifted by the time difference.
 * Returns null when the ranges never overlap.
 */
export function sharedHours(
	mine: HourRange,
	theirs: HourRange,
	theyAreAheadBy: number
): HourRange | null {
	const theirsInMine = { from: theirs.from - theyAreAheadBy, to: theirs.to - theyAreAheadBy };
	const from = Math.max(mine.from, theirsInMine.from);
	const to = Math.min(mine.to, theirsInMine.to);
	return to > from ? { from, to } : null;
}

/**
 * The hours when both people are free, in *my* local hours (each range within 0–24).
 * Unlike sharedHours, this also finds overlaps across midnight: their evening can fall
 * on my previous or next day.
 */
export function sharedHoursAround(
	mine: HourRange,
	theirs: HourRange,
	theyAreAheadBy: number
): HourRange[] {
	const ranges: HourRange[] = [];
	for (const day of [-24, 0, 24]) {
		const overlap = sharedHours(mine, theirs, theyAreAheadBy + day);
		if (overlap) ranges.push(overlap);
	}
	return ranges.sort((a, b) => a.from - b.from);
}

/** "21:30" for 21.5; hours past midnight wrap round (25 → "01:00"). */
export function formatHour(hour: number): string {
	const minutes = Math.round((((hour % 24) + 24) % 24) * 60);
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * The moment when a wall-clock date and time ("2027-01-20T18:30", as a datetime-local
 * input gives it) happens in a time zone. Returns null for an unreadable value.
 */
export function zonedTimeToUtc(wall: string, timeZone: string): number | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(wall);
	if (!match) return null;
	const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
	const asUtc = Date.UTC(y, mo - 1, d, h, mi);
	if (Number.isNaN(asUtc)) return null;
	// Guess with the offset at that moment, then correct once around daylight saving changes.
	let result = asUtc - utcOffsetMinutes(new Date(asUtc), timeZone) * 60_000;
	result = asUtc - utcOffsetMinutes(new Date(result), timeZone) * 60_000;
	return result;
}

/** Date and time of a moment in a time zone, written for a locale ("Wed 20 Jan, 18:30"). */
export function localDateTime(date: Date, timeZone: string, locale: string): string {
	return new Intl.DateTimeFormat(locale, {
		timeZone,
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).format(date);
}

/** The hour (0–23, with minutes as a fraction) of a moment in a time zone. */
export function localHour(date: Date, timeZone: string): number {
	const [h = '0', m = '0'] = localTime(date, timeZone).split(':');
	return Number(h) + Number(m) / 60;
}

export type PartOfDay = 'morning' | 'lunchtime' | 'afternoon' | 'evening' | 'night';

/** Morning 5–12, lunchtime 12–14, afternoon 14–17, evening 17–22, night otherwise. */
export function partOfDay(hour: number): PartOfDay {
	if (hour >= 5 && hour < 12) return 'morning';
	if (hour >= 12 && hour < 14) return 'lunchtime';
	if (hour >= 14 && hour < 17) return 'afternoon';
	if (hour >= 17 && hour < 22) return 'evening';
	return 'night';
}

/** The window sky for a local hour: day 7–17, evening 17–21 and 5–7, night otherwise. */
export function skyFor(hour: number): 'day' | 'evening' | 'night' {
	if (hour >= 7 && hour < 17) return 'day';
	if ((hour >= 17 && hour < 21) || (hour >= 5 && hour < 7)) return 'evening';
	return 'night';
}

/** The datetime-local value ("2027-01-20T18:30") of a moment in a time zone. */
export function toLocalInput(at: number, timeZone: string): string {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat('en-CA', {
			timeZone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		})
			.formatToParts(new Date(at))
			.map((p) => [p.type, p.value])
	);
	return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
