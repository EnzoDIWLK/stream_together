import { describe, expect, it } from 'vitest';
import { driftCorrection, expectedPosition, sameFilm } from './playback';

describe('expectedPosition', () => {
	const playing = { playing: true, pos: 100, at: 10_000 };
	it('advances while playing', () => {
		expect(expectedPosition(playing, 12_500)).toBe(102.5);
	});
	it('stays put before the scheduled start and while paused', () => {
		expect(expectedPosition(playing, 9_000)).toBe(100);
		expect(expectedPosition({ ...playing, playing: false }, 99_000)).toBe(100);
	});
	it('stops at the end of the film', () => {
		expect(expectedPosition(playing, 1_000_000, 120)).toBe(120);
	});
});

describe('driftCorrection', () => {
	it('does nothing when in sync', () => {
		expect(driftCorrection(50.02, 50)).toEqual({ kind: 'none' });
	});
	it('slows down when ahead and speeds up when behind', () => {
		expect(driftCorrection(50.2, 50)).toEqual({ kind: 'rate', rate: 0.97 });
		expect(driftCorrection(49.8, 50)).toEqual({ kind: 'rate', rate: 1.03 });
	});
	it('jumps when the gap is large', () => {
		expect(driftCorrection(53, 50)).toEqual({ kind: 'seek', to: 50 });
	});
});

describe('sameFilm', () => {
	it('accepts small container differences and flags real ones', () => {
		expect(sameFilm(7_084.2, 7_084.9)).toBe(true);
		expect(sameFilm(7_084, 5_400)).toBe(false);
		expect(sameFilm(null, 5_400)).toBeNull();
	});
});
