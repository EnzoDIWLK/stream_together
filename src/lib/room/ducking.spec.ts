import { describe, expect, it } from 'vitest';
import { DUCKED, hearVoice, levelDb, silent, stepLevel } from './ducking.svelte';

describe('hearing someone talk', () => {
	it('needs a moment of speech, so a click does not lower the film', () => {
		let s = hearVoice(silent(), -20, 0);
		expect(s.speaking).toBe(false);
		s = hearVoice(s, -60, 50); // a click, then quiet
		s = hearVoice(s, -20, 100);
		s = hearVoice(s, -20, 200);
		expect(s.speaking).toBe(false);
		s = hearVoice(s, -20, 260);
		expect(s.speaking).toBe(true);
	});

	it('waits a little after the last word before saying they stopped', () => {
		let s = hearVoice(hearVoice(silent(), -25, 0), -25, 200);
		expect(s.speaking).toBe(true);
		s = hearVoice(s, -70, 300);
		s = hearVoice(s, -70, 1000);
		expect(s.speaking).toBe(true); // a pause between words
		s = hearVoice(s, -70, 1250);
		expect(s.speaking).toBe(false);
	});

	it('ignores quiet room noise', () => {
		let s = silent();
		for (let t = 0; t < 2000; t += 50) s = hearVoice(s, -55, t);
		expect(s.speaking).toBe(false);
	});
});

describe('moving the film volume', () => {
	it('goes down quickly and comes back gently', () => {
		let level = 1;
		for (let i = 0; i < 6; i++) level = stepLevel(level, true, 50); // 300 ms
		expect(level).toBeCloseTo(DUCKED, 5);
		level = stepLevel(level, false, 300);
		expect(level).toBeGreaterThan(DUCKED);
		expect(level).toBeLessThan(0.7);
		for (let i = 0; i < 30; i++) level = stepLevel(level, false, 50);
		expect(level).toBe(1);
	});
});

describe('levelDb', () => {
	it('measures full scale, half scale and silence', () => {
		expect(levelDb(new Float32Array([1, -1, 1, -1]))).toBeCloseTo(0, 5);
		expect(levelDb(new Float32Array([0.5, -0.5]))).toBeCloseTo(-6.02, 1);
		expect(levelDb(new Float32Array(4))).toBe(-Infinity);
	});
});
