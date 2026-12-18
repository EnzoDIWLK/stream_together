import { isAdmin } from '#lib/server/films.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	user: locals.user ? { name: locals.user.name, admin: isAdmin(locals.user.email) } : null
});
