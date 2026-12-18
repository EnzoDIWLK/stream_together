import { beforeEach, describe, expect, it } from 'vitest';
import {
	acceptInvite,
	createInvite,
	getSpace,
	readInvite,
	signIn,
	signUp,
	validateSignUp
} from './accounts';
import { openDb, type Db } from './db';
import { hashPassword, verifyPassword } from './password';
import { createSession, deleteSession, validateSession } from './sessions';
import { RateLimiter } from './rate-limit';

let db: Db;
beforeEach(() => {
	db = openDb(':memory:');
});

const enzo = {
	email: 'Enzo@Example.com',
	password: 'correct horse battery',
	name: 'Enzo',
	timeZone: 'Europe/Paris'
};
const vicky = {
	email: 'vicky@example.cn',
	password: 'another long secret',
	name: 'Vicky',
	timeZone: 'Asia/Shanghai'
};

async function account(input: typeof enzo) {
	const result = await signUp(db, input);
	if (!result.ok) throw new Error(result.errors.join());
	return result.userId;
}

describe('passwords', () => {
	it('verifies the right password only, with a salted hash', async () => {
		const hash = await hashPassword('correct horse battery');
		expect(hash).toMatch(/^scrypt\$32768\$8\$1\$/);
		expect(await hashPassword('correct horse battery')).not.toBe(hash);
		expect(await verifyPassword('correct horse battery', hash)).toBe(true);
		expect(await verifyPassword('wrong horse battery', hash)).toBe(false);
		expect(await verifyPassword('x', 'garbage')).toBe(false);
	});
});

describe('sign up and sign in', () => {
	it('explains what is wrong with the form', () => {
		expect(
			validateSignUp({ email: 'nope', password: 'short', name: ' ', timeZone: 'Mars/Base' })
		).toEqual(['email-invalid', 'password-short', 'name-missing', 'time-zone-invalid']);
	});

	it('creates an account with its own space and signs in case-insensitively', async () => {
		const id = await account(enzo);
		expect(await signIn(db, 'enzo@example.com', enzo.password)).toBe(id);
		expect(await signIn(db, 'enzo@example.com', 'wrong password!')).toBeNull();
		expect(await signIn(db, 'nobody@example.com', enzo.password)).toBeNull();
		const space = getSpace(db, id);
		expect(space?.me.name).toBe('Enzo');
		expect(space?.partner).toBeNull();
		expect(space?.roomCode).toMatch(/^[a-z]+-[a-z]+-[a-z2-9]{8}$/);
	});

	it('refuses a second account with the same email', async () => {
		await account(enzo);
		expect(await signUp(db, { ...enzo, email: 'ENZO@example.com' })).toEqual({
			ok: false,
			errors: ['email-taken']
		});
	});
});

describe('sessions', () => {
	it('signs in with the cookie token, expires, slides and signs out', async () => {
		const id = await account(enzo);
		const { token } = createSession(db, id, 0);
		expect(validateSession(db, token, 1_000)?.user.name).toBe('Enzo');
		// Used after 20 days: extended to 30 days from then.
		const later = 20 * 24 * 3600 * 1000;
		expect(validateSession(db, token, later)?.expiresAt).toBe(later + 30 * 24 * 3600 * 1000);
		expect(validateSession(db, token, later + 31 * 24 * 3600 * 1000)).toBeNull();
		const second = createSession(db, id);
		deleteSession(db, second.token);
		expect(validateSession(db, second.token)).toBeNull();
		expect(validateSession(db, 'made-up-token')).toBeNull();
	});
});

describe('invites', () => {
	it('lets the partner join once, then the space is full', async () => {
		const enzoId = await account(enzo);
		const vickyId = await account(vicky);
		const invite = createInvite(db, enzoId);
		expect(invite).not.toBeNull();
		const code = invite?.code ?? '';
		expect(readInvite(db, code)).toMatchObject({ ok: true, inviterName: 'Enzo' });

		expect(acceptInvite(db, vickyId, code)).toMatchObject({ ok: true });
		const space = getSpace(db, enzoId);
		expect(space?.partner?.name).toBe('Vicky');
		expect(getSpace(db, vickyId)?.id).toBe(space?.id);

		expect(readInvite(db, code)).toEqual({ ok: false, problem: 'used' });
		expect(createInvite(db, enzoId)).toBeNull();
	});

	it('expires after 7 days and only the latest link works', async () => {
		const enzoId = await account(enzo);
		const first = createInvite(db, enzoId, 0)?.code ?? '';
		const second = createInvite(db, enzoId, 0)?.code ?? '';
		expect(readInvite(db, first, 1)).toEqual({ ok: false, problem: 'not-found' });
		expect(readInvite(db, second, 8 * 24 * 3600 * 1000)).toEqual({ ok: false, problem: 'expired' });
	});

	it("can't be used on your own space or when you already have a partner", async () => {
		const enzoId = await account(enzo);
		const vickyId = await account(vicky);
		const third = await account({ ...vicky, email: 'third@example.com', name: 'Sam' });
		const code = createInvite(db, enzoId)?.code ?? '';
		expect(acceptInvite(db, enzoId, code)).toEqual({ ok: false, problem: 'own-invite' });
		acceptInvite(db, vickyId, createInvite(db, enzoId)?.code ?? '');
		const samInvite = createInvite(db, third)?.code ?? '';
		expect(acceptInvite(db, vickyId, samInvite)).toEqual({ ok: false, problem: 'already-paired' });
	});
});

describe('RateLimiter', () => {
	it('allows a few attempts per window', () => {
		const limiter = new RateLimiter(2, 1_000);
		expect(limiter.attempt('a', 0)).toBe(true);
		expect(limiter.attempt('a', 10)).toBe(true);
		expect(limiter.attempt('a', 20)).toBe(false);
		expect(limiter.attempt('a', 1_015)).toBe(true);
		expect(limiter.attempt('b', 20)).toBe(true);
	});
});
