import { error } from '@sveltejs/kit';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { isAdmin, libraryFilms, maxFilmBytes } from '#lib/server/films.js';
import type { PageServerLoad } from './$types';

/** The film library, for admins (ADMIN_EMAILS). Everyone else gets a plain 404. */
export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals, url);
	if (!isAdmin(user.email)) error(404, 'Not found');
	const films = libraryFilms(db());
	return {
		films,
		total: films.reduce((sum, f) => sum + f.size, 0),
		maxBytes: maxFilmBytes()
	};
};
