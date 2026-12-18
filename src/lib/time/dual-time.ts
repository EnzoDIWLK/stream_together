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
