import { json } from '@sveltejs/kit';
import { uploaderId } from '#lib/server/film-scope.js';
import { chunkBytes, findUpload, writeChunk } from '#lib/server/uploads.js';
import type { RequestHandler } from './$types';

/** One piece of a film. The body is the raw bytes; X-Chunk-Sha256 is checked when sent. */
export const PUT: RequestHandler = async ({ locals, params, request, url }) => {
	const session = await findUpload(params.id, uploaderId(locals, request, url));
	if (!session) return json({ problem: 'gone' }, { status: 404 });
	const length = Number(request.headers.get('content-length'));
	if (!Number.isFinite(length) || length > chunkBytes())
		return json({ problem: 'incomplete' }, { status: 400 });
	let body: Uint8Array;
	try {
		body = new Uint8Array(await request.arrayBuffer());
	} catch {
		return json({ problem: 'incomplete' }, { status: 400 });
	}
	const result = await writeChunk(
		session,
		Number(params.index),
		body,
		request.headers.get('x-chunk-sha256')
	);
	if ('problem' in result) return json(result, { status: result.problem === 'gone' ? 404 : 400 });
	return json(result);
};
