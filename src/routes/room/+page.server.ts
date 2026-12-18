import { getSpace } from '#lib/server/accounts.js';
import { db } from '#lib/server/db.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const space = locals.user ? getSpace(db(), locals.user.id) : null;
	return { privateRoom: space?.roomCode ?? null };
};
