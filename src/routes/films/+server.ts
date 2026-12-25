import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { uploader } from '#lib/server/film-scope.js';
import { checkUpload, saveFilm, sweepFilmsSometimes } from '#lib/server/films.js';
import { spaceChanged } from '#lib/server/space-events.js';
import type { RequestHandler } from './$types';

/**
 * Uploads a film in one request: the body is the file itself (not a form), streamed to disk.
 * ?scope=library (admins) or ?scope=space (shared with your partner), &title=…&name=file.mp4
 * The site itself uses the resumable uploads in /films/uploads; this stays for scripts.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
	const { userId, coupleId } = uploader(locals, request, url, url.searchParams.get('scope'));
	const size = Number(request.headers.get('content-length'));
	const check = checkUpload(db(), {
		filename: url.searchParams.get('name') ?? '',
		size,
		title: url.searchParams.get('title') ?? '',
		coupleId
	});
	if (!check.ok) return json({ problem: check.problem }, { status: 400 });
	if (!request.body) return json({ problem: 'empty' }, { status: 400 });

	sweepFilmsSometimes(db());
	const film = await saveFilm(db(), request.body, {
		size,
		mime: check.mime,
		ext: check.ext,
		title: check.title,
		coupleId,
		userId
	});
	if ('problem' in film) return json(film, { status: 400 });
	if (coupleId) spaceChanged(coupleId);
	return json({ film }, { status: 201 });
};
