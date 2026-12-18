import { expect, it } from 'vitest';
import { parseInviteCode } from './invite-code';

it('reads the code from a link, a Chinese-page link or the code alone', () => {
	expect(parseInviteCode('https://lamplight.example/join/9YGnDKptFdtaaIRD')).toBe(
		'9YGnDKptFdtaaIRD'
	);
	expect(parseInviteCode(' https://lamplight.example/zh/join/9YGnDKptFdtaaIRD/ ')).toBe(
		'9YGnDKptFdtaaIRD'
	);
	expect(parseInviteCode('9YGnDKptFdtaaIRD')).toBe('9YGnDKptFdtaaIRD');
});

it('rejects anything else', () => {
	expect(parseInviteCode('')).toBeNull();
	expect(parseInviteCode('https://lamplight.example/room/amber-window-k7m2qx9p')).toBeNull();
	expect(parseInviteCode('hello there')).toBeNull();
});
