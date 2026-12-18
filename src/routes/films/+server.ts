import { error, json } from '@sveltejs/kit';
import { getSpace } from '#lib/server/accounts.js';
import { db } from '#lib/server/db.js';
import { checkUpload, isAdmin, saveFilm, sweepFilmsSometimes } from '#lib/server/films.js';
import { spaceChanged } from '#lib/server/space-events.js';
import type { RequestHandler } from './$types';

/**
 * Uploads a film. The body is the file itself (not a form), streamed to disk.
 * ?scope=library (admins) or ?scope=space (shared with your partner), &title=…&name=file.mp4
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
	const user = locals.user;
	if (!user) error(401, 'Sign in first');
	// Only this site may upload (the session cookie is SameSite=Lax too).
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) error(403, 'Cross-site upload');
	const scope = url.searchParams.get('scope');
	if (scope !== 'library' && scope !== 'space') error(400, 'Unknown scope');
	if (scope === 'library' && !isAdmin(user.email)) error(403, 'Admins only');
	const space = getSpace(db(), user.id);
	const coupleId = scope === 'space' ? (space?.id ?? null) : null;
	if (scope === 'space' && !coupleId) error(400, 'No space');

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
		userId: user.id
	});
	if ('problem' in film) return json(film, { status: 400 });
	if (coupleId) spaceChanged(coupleId);
	return json({ film }, { status: 201 });
};
