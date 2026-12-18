import { error, json } from '@sveltejs/kit';
import { createTicket, ticketSecret } from '../../../../../realtime/ticket.ts';
import { roomSpace } from '#lib/server/room-access.js';
import type { RequestHandler } from './$types';

/** A short-lived ticket for the realtime service, only for the two people of this room's space. */
export const GET: RequestHandler = ({ locals, params, setHeaders }) => {
	if (!locals.user) error(401, 'Sign in first');
	if (!roomSpace(locals.user.id, params.code)) error(403, 'Not your room');
	setHeaders({ 'cache-control': 'no-store' });
	return json({
		ticket: createTicket(
			{ room: params.code, user: locals.user.id, name: locals.user.name },
			ticketSecret()
		)
	});
};
