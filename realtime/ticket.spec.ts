import { describe, expect, it } from 'vitest';
import { createTicket, ticketSecret, verifyTicket } from './ticket';

const secret = 'test-secret';
const claims = { room: 'amber-window-k7m2qx9p', user: 'u1', name: 'Enzo' };

describe('room tickets', () => {
	it('accepts a fresh ticket for its own room', () => {
		const ticket = createTicket(claims, secret, 1_000);
		expect(verifyTicket(ticket, claims.room, secret, 2_000)).toEqual({ ...claims, exp: 121_000 });
	});
	it('refuses another room, an expired ticket, a wrong secret and tampering', () => {
		const ticket = createTicket(claims, secret, 1_000);
		expect(verifyTicket(ticket, 'other-room-123', secret, 2_000)).toBeNull();
		expect(verifyTicket(ticket, claims.room, secret, 121_001)).toBeNull();
		expect(verifyTicket(ticket, claims.room, 'other-secret', 2_000)).toBeNull();
		const [payload, signature] = ticket.split('.');
		const forged = Buffer.from(JSON.stringify({ ...claims, name: 'Mallory', exp: 9e15 })).toString(
			'base64url'
		);
		expect(verifyTicket(`${forged}.${signature}`, claims.room, secret, 2_000)).toBeNull();
		expect(verifyTicket(`${payload}`, claims.room, secret, 2_000)).toBeNull();
		expect(verifyTicket('garbage', claims.room, secret, 2_000)).toBeNull();
	});
	it('requires a real secret in production', () => {
		expect(() => ticketSecret({ NODE_ENV: 'production' })).toThrow('ROOM_TICKET_SECRET');
		expect(ticketSecret({ NODE_ENV: 'production', ROOM_TICKET_SECRET: 's' })).toBe('s');
		expect(ticketSecret({})).toContain('dev');
	});
});
