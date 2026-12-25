import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { uploader } from '#lib/server/film-scope.js';
import { sweepFilmsSometimes } from '#lib/server/films.js';
import { startUpload, sweepUploads } from '#lib/server/uploads.js';
import type { RequestHandler } from './$types';

/** Starts a resumable upload. Body: { scope, name, size, title }. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
	let input: { scope?: unknown; name?: unknown; size?: unknown; title?: unknown };
	try {
		input = (await request.json()) as typeof input;
	} catch {
		return json({ problem: 'empty' }, { status: 400 });
	}
	const { userId, coupleId } = uploader(locals, request, url, input.scope);
	sweepFilmsSometimes(db());
	await sweepUploads();
	const started = await startUpload(db(), {
		userId,
		coupleId,
		filename: typeof input.name === 'string' ? input.name : '',
		size: Number(input.size),
		title: typeof input.title === 'string' ? input.title : ''
	});
	if ('problem' in started) return json(started, { status: 400 });
	return json(started, { status: 201 });
};
