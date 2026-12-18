import { error } from '@sveltejs/kit';
import { m } from '#lib/paraglide/messages.js';
import { requireUser } from '#lib/server/auth.js';
import { roomSpace } from '#lib/server/room-access.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url, params }) => {
	const user = requireUser(locals, url);
	const space = roomSpace(user.id, params.code);
	if (!space) error(403, m.room_not_yours());
	return { myName: space.me.name, partnerName: space.partner?.name ?? null };
};
