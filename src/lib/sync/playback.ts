/**
 * Playback maths shared by both partners. Each side derives the film position from the
 * room's anchor and the shared clock, so there is no "leader": both compute the same answer.
 */

export interface PlaybackAnchor {
	playing: boolean;
	/** Film position in seconds at `at`. */
	pos: number;
	/** Shared-clock time in ms when the anchor takes effect. */
	at: number;
}

/** Where the film should be at shared time `now` (seconds), clamped to the film length. */
export function expectedPosition(
	anchor: PlaybackAnchor,
	now: number,
	duration?: number | null
): number {
	const elapsed = anchor.playing ? Math.max(0, now - anchor.at) / 1000 : 0;
	const pos = anchor.pos + elapsed;
	return duration ? Math.min(pos, duration) : pos;
}

export type Correction =
	{ kind: 'none' } | { kind: 'rate'; rate: number } | { kind: 'seek'; to: number };

/** Gaps under this are invisible; playback runs at normal speed. */
export const IN_SYNC_SECONDS = 0.04;
/** Gaps over this are fixed by jumping; smaller ones by playing slightly faster or slower. */
export const SEEK_SECONDS = 0.5;

/**
 * What to do about the gap between where the video is and where it should be.
 * Small gaps are closed by a 3% speed change nobody notices; large ones by a jump.
 */
export function driftCorrection(actual: number, expected: number): Correction {
	const gap = actual - expected;
	if (Math.abs(gap) > SEEK_SECONDS) return { kind: 'seek', to: expected };
	if (Math.abs(gap) > IN_SYNC_SECONDS) return { kind: 'rate', rate: gap > 0 ? 0.97 : 1.03 };
	return { kind: 'none' };
}

/** True when two film lengths are close enough to be the same film (container rounding differs). */
export function sameFilm(
	a: number | null | undefined,
	b: number | null | undefined
): boolean | null {
	if (!a || !b) return null;
	return Math.abs(a - b) <= 1.5;
}
