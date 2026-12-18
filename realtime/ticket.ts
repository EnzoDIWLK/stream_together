/**
 * Room tickets: proof, signed by the site, that a signed-in person may enter a movie room.
 * The site and the realtime service share ROOM_TICKET_SECRET; the realtime service never
 * needs the database, it only checks the signature, the room and the expiry.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface TicketClaims {
	/** Room code. */
	room: string;
	/** Account id: stays the same across reconnections and tabs. */
	user: string;
	/** First name shown to the partner. */
	name: string;
	/** Expiry, ms since epoch. */
	exp: number;
}

/** Tickets only need to live long enough to open the WebSocket. */
const TICKET_TTL_MS = 2 * 60 * 1000;

const DEV_SECRET = 'lamplight-dev-secret-not-for-production';

/** ROOM_TICKET_SECRET; a fixed value in development, required in production. */
export function ticketSecret(env: NodeJS.ProcessEnv = process.env): string {
	const secret = env.ROOM_TICKET_SECRET;
	if (secret) return secret;
	if (env.NODE_ENV === 'production')
		throw new Error('ROOM_TICKET_SECRET must be set in production');
	return DEV_SECRET;
}

function sign(payload: string, secret: string): string {
	return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createTicket(
	claims: Omit<TicketClaims, 'exp'>,
	secret: string,
	now = Date.now()
): string {
	const payload = Buffer.from(JSON.stringify({ ...claims, exp: now + TICKET_TTL_MS })).toString(
		'base64url'
	);
	return `${payload}.${sign(payload, secret)}`;
}

/** The claims of a valid, unexpired ticket for `room`, or null. */
export function verifyTicket(
	ticket: string,
	room: string,
	secret: string,
	now = Date.now()
): TicketClaims | null {
	const [payload, signature, extra] = ticket.split('.');
	if (!payload || !signature || extra !== undefined) return null;
	const expected = Buffer.from(sign(payload, secret));
	const given = Buffer.from(signature);
	if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
	let claims: unknown;
	try {
		claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
	} catch {
		return null;
	}
	const c = claims as Partial<TicketClaims>;
	if (typeof c.room !== 'string' || typeof c.user !== 'string' || typeof c.name !== 'string')
		return null;
	if (typeof c.exp !== 'number' || c.exp <= now || c.room !== room) return null;
	return { room: c.room, user: c.user, name: c.name, exp: c.exp };
}
