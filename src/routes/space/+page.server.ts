import { error } from '@sveltejs/kit';
import { getSpace } from '#lib/server/accounts.js';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals, url);
	const space = getSpace(db(), user.id);
	if (!space) error(500, 'Space missing');
	return { space };
};
