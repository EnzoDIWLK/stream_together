import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { uploaderId } from '#lib/server/film-scope.js';
import { spaceChanged } from '#lib/server/space-events.js';
import { cancelUpload, findUpload, finishUpload, uploadStatus } from '#lib/server/uploads.js';
import type { RequestHandler } from './$types';

const gone = () => json({ problem: 'gone' }, { status: 404 });

/** Which pieces have arrived, to continue an upload. */
export const GET: RequestHandler = async ({ locals, params, request, url }) => {
	const session = await findUpload(params.id, uploaderId(locals, request, url));
	return session ? json(uploadStatus(session)) : gone();
};

/** Finishes the upload: every piece must be there. */
export const POST: RequestHandler = async ({ locals, params, request, url }) => {
	const session = await findUpload(params.id, uploaderId(locals, request, url));
	if (!session) return gone();
	const film = await finishUpload(db(), session);
	if ('problem' in film) return json(film, { status: film.problem === 'gone' ? 404 : 400 });
	if (film.coupleId) spaceChanged(film.coupleId);
	return json({ film }, { status: 201 });
};

/** Gives up on an upload and frees its space. */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
	const session = await findUpload(params.id, uploaderId(locals, request, url));
	if (session) await cancelUpload(session);
	return new Response(null, { status: 204 });
};
