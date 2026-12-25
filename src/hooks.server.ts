import { sequence } from '@sveltejs/kit/hooks';
import type { Handle } from '@sveltejs/kit/hooks';
import { getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { db } from '#lib/server/db.js';
import { SESSION_COOKIE, validateSession } from '#lib/server/sessions.js';
import { chunkBytes } from '#lib/server/uploads.js';

const handleParaglide: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, ({ request, locale }) => {
		return resolve(
			{ ...event, request },
			{
				transformPageChunk: ({ html }) =>
					html
						.replace('%paraglide.lang%', locale)
						.replace('%paraglide.dir%', getTextDirection(locale))
			}
		);
	});

/** Reads the session cookie and puts the signed-in person in event.locals.user. */
const handleSession: Handle = ({ event, resolve }) => {
	const token = event.cookies.get(SESSION_COOKIE);
	event.locals.user = null;
	if (token) {
		const session = validateSession(db(), token);
		if (session) {
			event.locals.user = session.user;
			event.cookies.set(SESSION_COOKIE, token, {
				path: '/',
				httpOnly: true,
				sameSite: 'lax',
				expires: new Date(session.expiresAt)
			});
		} else {
			event.cookies.delete(SESSION_COOKIE, { path: '/' });
		}
	}
	return resolve(event);
};

/**
 * The server accepts large bodies (BODY_SIZE_LIMIT=Infinity) only so films can be uploaded.
 * Pieces of a resumable upload may be one chunk long; everything else keeps a small limit:
 * 1 MB, enough for any form and a data file upload.
 */
const SMALL_BODY = 1024 * 1024;
const CHUNK_PATH = /^\/films\/uploads\/[^/]+\/\d+$/;
function bodyLimit(method: string, path: string): number {
	if (method === 'POST' && path === '/films') return Infinity;
	if (method === 'PUT' && CHUNK_PATH.test(path)) return chunkBytes() + 64 * 1024;
	return SMALL_BODY;
}
const handleBodyLimit: Handle = ({ event, resolve }) => {
	const length = Number(event.request.headers.get('content-length') ?? 0);
	if (length > bodyLimit(event.request.method, event.url.pathname)) {
		return new Response('Request too large', { status: 413 });
	}
	return resolve(event);
};

export const handle: Handle = sequence(handleBodyLimit, handleSession, handleParaglide);
