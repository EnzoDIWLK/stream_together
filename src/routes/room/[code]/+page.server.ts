import { error } from '@sveltejs/kit';
import { isGuestRoom } from '../../../../realtime/rooms.ts';
import { m } from '#lib/paraglide/messages.js';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { coupleQuotaBytes, libraryFilms, spaceFilms, spaceUsage } from '#lib/server/films.js';
import { roomSpace } from '#lib/server/room-access.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url, params }) => {
	if (isGuestRoom(params.code)) {
		return {
			kind: 'guest' as const,
			myName: locals.user?.name ?? null,
			partnerName: null,
			myId: null,
			library: [],
			shared: [],
			usage: 0,
			quota: 0
		};
	}
	const user = requireUser(locals, url);
	const space = roomSpace(user.id, params.code);
	if (!space) error(403, m.room_not_yours());
	return {
		kind: 'private' as const,
		myName: space.me.name,
		partnerName: space.partner?.name ?? null,
		myId: space.me.id,
		library: libraryFilms(db()),
		shared: spaceFilms(db(), space.id),
		usage: spaceUsage(db(), space.id),
		quota: coupleQuotaBytes()
	};
};
