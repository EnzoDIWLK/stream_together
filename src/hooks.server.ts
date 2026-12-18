import { sequence } from '@sveltejs/kit/hooks';
import type { Handle } from '@sveltejs/kit/hooks';
import { getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';
import { db } from '#lib/server/db.js';
import { SESSION_COOKIE, validateSession } from '#lib/server/sessions.js';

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
 * Everything else keeps a small limit: 1 MB, enough for any form and a data file upload.
 */
const SMALL_BODY = 1024 * 1024;
const handleBodyLimit: Handle = ({ event, resolve }) => {
	const length = Number(event.request.headers.get('content-length') ?? 0);
	const isFilmUpload = event.request.method === 'POST' && event.url.pathname === '/films';
	if (!isFilmUpload && length > SMALL_BODY) {
		return new Response('Request too large', { status: 413 });
	}
	return resolve(event);
};

export const handle: Handle = sequence(handleBodyLimit, handleSession, handleParaglide);
