import { error } from '@sveltejs/kit';
import { isGuestRoom } from '../../../../realtime/rooms.ts';
import { m } from '#lib/paraglide/messages.js';
import { requireUser } from '#lib/server/auth.js';
import { roomSpace } from '#lib/server/room-access.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url, params }) => {
	if (isGuestRoom(params.code)) {
		return { kind: 'guest' as const, myName: locals.user?.name ?? null, partnerName: null };
	}
	const user = requireUser(locals, url);
	const space = roomSpace(user.id, params.code);
	if (!space) error(403, m.room_not_yours());
	return {
		kind: 'private' as const,
		myName: space.me.name,
		partnerName: space.partner?.name ?? null
	};
};
