import { describe, expect, it } from 'vitest';
import { isPolite, parseSignal } from './signal';

describe('parseSignal', () => {
	it('accepts offers, answers, candidates and hang-ups', () => {
		expect(
			parseSignal({ kind: 'description', description: { type: 'offer', sdp: 'v=0' } })
		).toEqual({
			kind: 'description',
			description: { type: 'offer', sdp: 'v=0' }
		});
		expect(
			parseSignal({ kind: 'candidate', candidate: { candidate: 'candidate:1', sdpMid: '0' } })
		).toEqual({
			kind: 'candidate',
			candidate: { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: null }
		});
		expect(parseSignal({ kind: 'hangup' })).toEqual({ kind: 'hangup' });
	});
	it('rejects anything else', () => {
		expect(parseSignal(null)).toBeNull();
		expect(
			parseSignal({ kind: 'description', description: { type: 'rollback', sdp: '' } })
		).toBeNull();
		expect(parseSignal({ kind: 'candidate', candidate: { candidate: 42 } })).toBeNull();
	});
});

describe('isPolite', () => {
	it('makes exactly one side polite', () => {
		expect(isPolite('b', 'a')).toBe(true);
		expect(isPolite('a', 'b')).toBe(false);
	});
});
