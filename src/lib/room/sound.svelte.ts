/**
 * Each person's own sound mix in the movie room: how loud the film is, and how loud the other
 * people's voices are. It only changes what this browser plays, so each side can set its own,
 * and it is remembered for next time.
 */

const KEY = 'lamplight-sound';

export interface SoundLevels {
	/** 0 to 1. */
	film: number;
	filmMuted: boolean;
	/** 0 to 1. */
	voice: number;
	voiceMuted: boolean;
	/** Lower the film while someone on the call talks. */
	duck: boolean;
}

const DEFAULTS: SoundLevels = {
	film: 1,
	filmMuted: false,
	voice: 1,
	voiceMuted: false,
	duck: true
};

const clamp = (v: unknown, fallback: number) =>
	typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

/** Reads saved levels, ignoring anything missing or out of range. */
export function parseLevels(raw: string | null): SoundLevels {
	if (!raw) return { ...DEFAULTS };
	try {
		const v = JSON.parse(raw) as Partial<Record<keyof SoundLevels, unknown>>;
		return {
			film: clamp(v.film, DEFAULTS.film),
			filmMuted: v.filmMuted === true,
			voice: clamp(v.voice, DEFAULTS.voice),
			voiceMuted: v.voiceMuted === true,
			duck: v.duck !== false
		};
	} catch {
		return { ...DEFAULTS };
	}
}

export class RoomSound {
	film = $state(DEFAULTS.film);
	filmMuted = $state(DEFAULTS.filmMuted);
	voice = $state(DEFAULTS.voice);
	voiceMuted = $state(DEFAULTS.voiceMuted);
	duck = $state(DEFAULTS.duck);

	constructor() {
		let saved: string | null = null;
		try {
			saved = localStorage.getItem(KEY);
		} catch {
			// No storage (private mode): defaults, not remembered.
		}
		Object.assign(this, parseLevels(saved));
	}

	save() {
		try {
			localStorage.setItem(
				KEY,
				JSON.stringify({
					film: this.film,
					filmMuted: this.filmMuted,
					voice: this.voice,
					voiceMuted: this.voiceMuted,
					duck: this.duck
				})
			);
		} catch {
			// Not remembered, still applied.
		}
	}
}

/** Applies a level to a video element. */
export function applyLevel(el: HTMLMediaElement, level: number, muted: boolean) {
	el.volume = level;
	el.muted = muted;
}

/**
 * iPhones and iPads ignore volume set by a page (the side buttons decide); muting still works.
 * There, the sliders are replaced by mute buttons.
 */
export function volumeAdjustable(): boolean {
	try {
		const probe = document.createElement('audio');
		probe.volume = 0.5;
		return probe.volume === 0.5;
	} catch {
		return false;
	}
}
