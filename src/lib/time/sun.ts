/**
 * Where the sun and moon sit in a window's sky. Sunrise and sunset are either simple (6:00 and
 * 18:00 everywhere) or real ones for the time zone's city, from the standard astronomical
 * approximation (as in the public-domain NOAA and SunCalc formulas, accurate to a few minutes).
 */
import { localHour, toLocalInput, zonedTimeToUtc } from './dual-time';
import { ZONE_COORDS } from './zone-coords';

export type SkyMode = 'simple' | 'real';

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2440588;
const J2000 = 2451545;
const J0 = 0.0009;
const OBLIQUITY = RAD * 23.4397;

const toDays = (ms: number) => ms / DAY_MS - 0.5 + J1970 - J2000;
const fromJulian = (j: number) => (j + 0.5 - J1970) * DAY_MS;
const meanAnomaly = (d: number) => RAD * (357.5291 + 0.98560028 * d);
const eclipticLongitude = (m: number) =>
	m +
	RAD * (1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 0.0003 * Math.sin(3 * m)) +
	RAD * 102.9372 +
	Math.PI;

/**
 * Sunrise and sunset (UTC ms) around the given moment at a latitude and longitude, or 'day' /
 * 'night' when the sun never sets or never rises that day (far north and south).
 */
export function sunTimes(
	at: number,
	lat: number,
	lon: number
): { rise: number; set: number } | 'day' | 'night' {
	const lw = RAD * -lon;
	const phi = RAD * lat;
	const n = Math.round(toDays(at) - J0 - lw / (2 * Math.PI));
	const ds = J0 + lw / (2 * Math.PI) + n;
	const m = meanAnomaly(ds);
	const l = eclipticLongitude(m);
	const dec = Math.asin(Math.sin(OBLIQUITY) * Math.sin(l));
	const noon = J2000 + ds + 0.0053 * Math.sin(m) - 0.0069 * Math.sin(2 * l);
	const cosH =
		(Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
	if (cosH < -1) return 'day';
	if (cosH > 1) return 'night';
	const w = Math.acos(cosH);
	const set =
		J2000 + (J0 + (w + lw) / (2 * Math.PI) + n) + 0.0053 * Math.sin(m) - 0.0069 * Math.sin(2 * l);
	const rise = noon - (set - noon);
	return { rise: fromJulian(rise), set: fromJulian(set) };
}

/** Sunrise and sunset as local hours for a time zone on the day of `now` there. */
export function localSunHours(
	now: Date,
	timeZone: string,
	mode: SkyMode
): { rise: number; set: number } | 'day' | 'night' {
	const coords = mode === 'real' ? ZONE_COORDS[timeZone] : undefined;
	if (!coords) return { rise: 6, set: 18 };
	const day = toLocalInput(now.getTime(), timeZone).slice(0, 10);
	const noon = zonedTimeToUtc(`${day}T12:00`, timeZone) ?? now.getTime();
	const times = sunTimes(noon, coords[0], coords[1]);
	if (typeof times === 'string') return times;
	return {
		rise: localHour(new Date(times.rise), timeZone),
		set: localHour(new Date(times.set), timeZone)
	};
}

export interface SkyState {
	/** 0 at night, 1 in full daylight. */
	light: number;
	/** 0–1: how much of the dawn or sunset colours show. */
	glow: number;
	/** 0–1 along the sun's arc (left to right), or null when it is below the horizon. */
	sun: number | null;
	/** 0–1 along the moon's arc, or null in daytime. */
	moon: number | null;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** The sky for a local hour, given the local sunrise and sunset. */
export function skyAt(
	hour: number,
	sun: { rise: number; set: number } | 'day' | 'night'
): SkyState {
	if (sun === 'day') return { light: 1, glow: 0, sun: 0.5, moon: null };
	if (sun === 'night') return { light: 0, glow: 0, sun: null, moon: (hour % 24) / 24 };
	const { rise, set } = sun;
	// Light grows from half an hour before sunrise to 1.5 h after, and fades the same way
	// around sunset; the warm colours peak at sunrise and sunset themselves.
	const light = Math.min(clamp((hour - (rise - 0.5)) / 2), clamp((set + 0.5 - hour) / 2));
	const glow = Math.max(
		clamp(1 - Math.abs(hour - rise) / 1.25),
		clamp(1 - Math.abs(hour - set) / 1.25)
	);
	if (hour >= rise && hour < set)
		return { light, glow, sun: (hour - rise) / (set - rise), moon: null };
	const nightLength = 24 - (set - rise);
	return { light, glow, sun: null, moon: ((((hour - set) % 24) + 24) % 24) / nightLength };
}
