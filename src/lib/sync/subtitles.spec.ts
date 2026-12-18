import { describe, expect, it } from 'vitest';
import { toWebVtt } from './subtitles';

describe('toWebVtt', () => {
	it('converts SubRip cues', () => {
		const srt =
			'\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nBonjour\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\n你好\r\n';
		expect(toWebVtt(srt)).toBe(
			'WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nBonjour\n\n00:00:03.000 --> 00:00:04.000\n你好\n'
		);
	});
	it('leaves WebVTT alone', () => {
		expect(toWebVtt('WEBVTT\n\n00:01.000 --> 00:02.000\nHi\n')).toBe(
			'WEBVTT\n\n00:01.000 --> 00:02.000\nHi\n'
		);
	});
});
