import { m } from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import { localDateTime, localTime } from '#lib/time/dual-time.js';

/** English dates in the Figma style ("Sat 4 Jan, 18:20"), Chinese ones as Chinese readers expect. */
const dateLocale = () => (getLocale() === 'en' ? 'en-GB' : getLocale());

/** "Sun 20 Dec, 14:00" for a moment in a time zone, in the current language. */
export function when(at: number, timeZone: string): string {
	return localDateTime(new Date(at), timeZone, dateLocale());
}

const day = (at: number, timeZone: string) =>
	new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(new Date(at));

/**
 * A plan's time for me and for my partner. The partner's side drops the date when it is the
 * same day for both ("Sun 20 Dec, 13:30" and "20:30").
 */
export function whenPair(at: number, mine: string, theirs: string): [string, string] {
	return [
		when(at, mine),
		day(at, mine) === day(at, theirs) ? localTime(new Date(at), theirs) : when(at, theirs)
	];
}

/** "3 days", "1 day", "1 h 50 min" or "12 min" until a moment. */
export function duration(ms: number): string {
	const minutes = Math.max(1, Math.round(ms / 60_000));
	if (minutes >= 24 * 60) {
		const days = Math.round(minutes / 1440);
		return days === 1 ? m.duration_one_day() : m.duration_days({ days });
	}
	if (minutes >= 60) return m.duration_hm({ h: Math.floor(minutes / 60), min: minutes % 60 });
	return m.duration_min({ min: minutes });
}
