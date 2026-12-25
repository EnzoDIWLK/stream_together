import { describe, expect, it } from 'vitest';
import { parseLevels } from './sound.svelte';

describe('saved sound levels', () => {
	it('start at full volume, unmuted', () => {
		expect(parseLevels(null)).toEqual({
			film: 1,
			filmMuted: false,
			voice: 1,
			voiceMuted: false,
			duck: true
		});
		expect(parseLevels('not json')).toEqual(parseLevels(null));
	});

	it('keep valid values and ignore broken ones', () => {
		expect(parseLevels('{"film":0.3,"filmMuted":true,"voice":0.8}')).toEqual({
			film: 0.3,
			filmMuted: true,
			voice: 0.8,
			voiceMuted: false,
			duck: true
		});
		expect(parseLevels('{"film":7,"voice":-1,"voiceMuted":"yes"}')).toEqual({
			film: 1,
			filmMuted: false,
			voice: 0,
			voiceMuted: false,
			duck: true
		});
		expect(parseLevels('{"duck":false}').duck).toBe(false);
		expect(parseLevels('{"film":"loud"}').film).toBe(1);
	});
});
