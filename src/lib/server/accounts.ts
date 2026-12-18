import { newRoomCode } from '#lib/sync/room-code.js';
import { transaction, type Db } from './db';
import { hashPassword, verifyPassword } from './password';
import { hashToken, newId, newToken } from './tokens';

const INVITE_DAYS = 7;
const DAY = 24 * 3600 * 1000;

export type SignUpError =
	'email-invalid' | 'email-taken' | 'password-short' | 'name-missing' | 'time-zone-invalid';

export interface SignUpInput {
	email: string;
	password: string;
	name: string;
	timeZone: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 10;

export function isTimeZone(tz: string): boolean {
	try {
		new Intl.DateTimeFormat('en', { timeZone: tz });
		return tz.includes('/') || tz === 'UTC';
	} catch {
		return false;
	}
}

/** Checks sign-up details; returns the problems, if any. */
export function validateSignUp(input: SignUpInput): SignUpError[] {
	const errors: SignUpError[] = [];
	if (!EMAIL.test(input.email.trim()) || input.email.length > 254) errors.push('email-invalid');
	if (input.password.length < MIN_PASSWORD || input.password.length > 256)
		errors.push('password-short');
	if (!input.name.trim()) errors.push('name-missing');
	if (!isTimeZone(input.timeZone)) errors.push('time-zone-invalid');
	return errors;
}

/** Creates an account and its own shared space (waiting for a partner). */
export async function signUp(
	db: Db,
	input: SignUpInput,
	now = Date.now()
): Promise<{ ok: true; userId: string } | { ok: false; errors: SignUpError[] }> {
	const errors = validateSignUp(input);
	if (errors.length) return { ok: false, errors };
	const email = input.email.trim().toLowerCase();
	if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email))
		return { ok: false, errors: ['email-taken'] };

	const passwordHash = await hashPassword(input.password);
	const userId = newId();
	transaction(db, () => {
		db.prepare(
			'INSERT INTO users (id, email, password_hash, name, time_zone, created_at) VALUES (?, ?, ?, ?, ?, ?)'
		).run(userId, email, passwordHash, input.name.trim().slice(0, 40), input.timeZone, now);
		createCoupleFor(db, userId, now);
	});
	return { ok: true, userId };
}

function createCoupleFor(db: Db, userId: string, now: number): string {
	const coupleId = newId();
	db.prepare('INSERT INTO couples (id, room_code, created_at) VALUES (?, ?, ?)').run(
		coupleId,
		newRoomCode(),
		now
	);
	db.prepare('INSERT INTO couple_members (couple_id, user_id, joined_at) VALUES (?, ?, ?)').run(
		coupleId,
		userId,
		now
	);
	return coupleId;
}

/** The account for an email and password, or null. Takes the same time whether or not the email exists. */
export async function signIn(db: Db, email: string, password: string): Promise<string | null> {
	const row = db
		.prepare('SELECT id, password_hash FROM users WHERE email = ?')
		.get(email.trim().toLowerCase()) as { id: string; password_hash: string } | undefined;
	const ok = await verifyPassword(password, row?.password_hash ?? DUMMY_HASH);
	return row && ok ? row.id : null;
}

// A real hash of a random password, so unknown emails cost the same time as known ones.
const DUMMY_HASH =
	'scrypt$32768$8$1$c2FsdHNhbHRzYWx0c2FsdA==$yWb2m9q3x8Q0d1Yk5uJ2lQ6Q7n0bHc0q2x1u7mQ3x9Y=';

export interface Member {
	id: string;
	name: string;
	timeZone: string;
}

export interface Space {
	id: string;
	roomCode: string;
	me: Member;
	partner: Member | null;
}

/** The person's shared space: themselves and, once they've joined, their partner. */
export function getSpace(db: Db, userId: string): Space | null {
	const rows = db
		.prepare(
			`SELECT c.id AS couple_id, c.room_code, u.id, u.name, u.time_zone
			 FROM couple_members mine
			 JOIN couples c ON c.id = mine.couple_id
			 JOIN couple_members m ON m.couple_id = c.id
			 JOIN users u ON u.id = m.user_id
			 WHERE mine.user_id = ?
			 ORDER BY m.joined_at`
		)
		.all(userId) as Array<{
		couple_id: string;
		room_code: string;
		id: string;
		name: string;
		time_zone: string;
	}>;
	const first = rows[0];
	if (!first) return null;
	const members = rows.map((r) => ({ id: r.id, name: r.name, timeZone: r.time_zone }));
	const me = members.find((m) => m.id === userId);
	if (!me) return null;
	return {
		id: first.couple_id,
		roomCode: first.room_code,
		me,
		partner: members.find((m) => m.id !== userId) ?? null
	};
}

/**
 * A new invite link code for the person's space. Earlier unused invites stop working,
 * so only the latest link shared is valid. Only a hash of the code is stored.
 */
export function createInvite(
	db: Db,
	userId: string,
	now = Date.now()
): { code: string; expiresAt: number } | null {
	const space = getSpace(db, userId);
	if (!space || space.partner) return null;
	const code = newToken(12);
	const expiresAt = now + INVITE_DAYS * DAY;
	transaction(db, () => {
		db.prepare('DELETE FROM invites WHERE couple_id = ? AND used_at IS NULL').run(space.id);
		db.prepare(
			'INSERT INTO invites (code_hash, couple_id, created_by, expires_at) VALUES (?, ?, ?, ?)'
		).run(hashToken(code), space.id, userId, expiresAt);
	});
	return { code, expiresAt };
}

export type InviteProblem =
	'not-found' | 'expired' | 'used' | 'full' | 'own-invite' | 'already-paired';

/** What an invite link leads to, or why it can't be used. */
export function readInvite(
	db: Db,
	code: string,
	now = Date.now()
): { ok: true; coupleId: string; inviterName: string } | { ok: false; problem: InviteProblem } {
	const row = db
		.prepare(
			`SELECT i.couple_id, i.expires_at, i.used_at, u.name,
				(SELECT COUNT(*) FROM couple_members m WHERE m.couple_id = i.couple_id) AS members
			 FROM invites i JOIN users u ON u.id = i.created_by WHERE i.code_hash = ?`
		)
		.get(hashToken(code)) as
		| {
				couple_id: string;
				expires_at: number;
				used_at: number | null;
				name: string;
				members: number;
		  }
		| undefined;
	if (!row) return { ok: false, problem: 'not-found' };
	if (row.used_at) return { ok: false, problem: 'used' };
	if (row.expires_at <= now) return { ok: false, problem: 'expired' };
	if (row.members >= 2) return { ok: false, problem: 'full' };
	return { ok: true, coupleId: row.couple_id, inviterName: row.name };
}

/**
 * Joins the inviter's space. The person's own space is removed if they were alone in it;
 * someone already with a partner can't join another space.
 */
export function acceptInvite(
	db: Db,
	userId: string,
	code: string,
	now = Date.now()
): { ok: true; spaceId: string } | { ok: false; problem: InviteProblem } {
	return transaction(db, () => {
		const invite = readInvite(db, code, now);
		if (!invite.ok) return invite;
		const current = getSpace(db, userId);
		if (current?.id === invite.coupleId) return { ok: false, problem: 'own-invite' };
		if (current?.partner) return { ok: false, problem: 'already-paired' };
		if (current) db.prepare('DELETE FROM couples WHERE id = ?').run(current.id);
		db.prepare('INSERT INTO couple_members (couple_id, user_id, joined_at) VALUES (?, ?, ?)').run(
			invite.coupleId,
			userId,
			now
		);
		db.prepare('UPDATE invites SET used_at = ? WHERE code_hash = ?').run(now, hashToken(code));
		return { ok: true, spaceId: invite.coupleId };
	});
}
