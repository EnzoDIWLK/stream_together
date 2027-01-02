import { error, text } from '@sveltejs/kit';
import { getSpace } from '#lib/server/accounts.js';
import { db } from '#lib/server/db.js';
import { canWatch, filmFingerprint, getFilm } from '#lib/server/films.js';
import type { RequestHandler } from './$types';

/** What the movie room compares to tell whether two people have the same file. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const viewer = locals.user ? { coupleId: getSpace(db(), locals.user.id)?.id ?? null } : null;
	const film = getFilm(db(), params.id);
	if (!film || !canWatch(film, viewer)) error(404, 'Not found');
	return text(await filmFingerprint(film), {
		headers: { 'cache-control': 'private, max-age=3600' }
	});
};
