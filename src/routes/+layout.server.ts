import { db } from '#lib/server/db.js';
import { isAdmin } from '#lib/server/films.js';
import { skyMode } from '#lib/server/settings.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	user: locals.user
		? {
				name: locals.user.name,
				admin: isAdmin(locals.user.email),
				sky: skyMode(db(), locals.user.id)
			}
		: null
});
