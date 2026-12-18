import { error } from '@sveltejs/kit';
import { getSpace } from '#lib/server/accounts.js';
import { db } from '#lib/server/db.js';
import {
	canDelete,
	canWatch,
	deleteFilm,
	filmStream,
	getFilm,
	isAdmin,
	parseRange
} from '#lib/server/films.js';
import { spaceChanged } from '#lib/server/space-events.js';
import type { RequestHandler } from './$types';

function viewer(locals: App.Locals) {
	if (!locals.user) return null;
	return {
		coupleId: getSpace(db(), locals.user.id)?.id ?? null,
		admin: isAdmin(locals.user.email)
	};
}

/** Streams a film, with byte ranges so the player can seek without downloading it all. */
export const GET: RequestHandler = ({ locals, params, request }) => {
	const film = getFilm(db(), params.id);
	if (!film || !canWatch(film, viewer(locals))) error(404, 'Not found');
	const headers: Record<string, string> = {
		'content-type': film.mime,
		'accept-ranges': 'bytes',
		'cache-control': 'private, max-age=3600'
	};
	const range = parseRange(request.headers.get('range'), film.size);
	if (range === 'invalid') {
		return new Response(null, {
			status: 416,
			headers: { 'content-range': `bytes */${film.size}` }
		});
	}
	if (!range) {
		return new Response(filmStream(film.file), {
			headers: { ...headers, 'content-length': String(film.size) }
		});
	}
	return new Response(filmStream(film.file, range), {
		status: 206,
		headers: {
			...headers,
			'content-length': String(range.end - range.start + 1),
			'content-range': `bytes ${range.start}-${range.end}/${film.size}`
		}
	});
};

export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) error(403, 'Cross-site request');
	const who = viewer(locals);
	const film = getFilm(db(), params.id);
	if (!film || !who || !canWatch(film, who) || !canDelete(film, who)) error(404, 'Not found');
	await deleteFilm(db(), film.id);
	if (film.coupleId) spaceChanged(film.coupleId);
	return new Response(null, { status: 204 });
};
