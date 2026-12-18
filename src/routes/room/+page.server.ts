import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { getSpace } from '#lib/server/accounts.js';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import type { PageServerLoad } from './$types';

/** /room opens your own space's movie room. */
export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals, url);
	const space = getSpace(db(), user.id);
	redirect(303, localizeHref(space ? `/room/${space.roomCode}` : '/space'));
};
