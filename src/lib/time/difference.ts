import { m } from '#lib/paraglide/messages.js';
import { hoursAhead } from './dual-time';

/** "7 hours ahead", "7 hours behind" or "Same time as you", in the current language. */
export function differenceLabel(now: Date, mine: string, theirs: string): string {
	const hours = hoursAhead(now, mine, theirs);
	if (hours === 0) return m.hours_same();
	return hours > 0 ? m.hours_ahead({ hours }) : m.hours_behind({ hours: -hours });
}
