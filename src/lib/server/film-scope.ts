import { error } from '@sveltejs/kit';
import { getSpace } from './accounts';
import { db } from './db';
import { isAdmin } from './films';

/**
 * Who is uploading, and where the film goes: the library (admins) or the uploader's space.
 * Throws the right HTTP error otherwise.
 */
export function uploader(
	locals: App.Locals,
	request: Request,
	url: URL,
	scope: unknown
): { userId: string; coupleId: string | null } {
	const user = locals.user;
	if (!user) error(401, 'Sign in first');
	// Only this site may upload (the session cookie is SameSite=Lax too).
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) error(403, 'Cross-site upload');
	if (scope !== 'library' && scope !== 'space') error(400, 'Unknown scope');
	if (scope === 'library') {
		if (!isAdmin(user.email)) error(403, 'Admins only');
		return { userId: user.id, coupleId: null };
	}
	const coupleId = getSpace(db(), user.id)?.id ?? null;
	if (!coupleId) error(400, 'No space');
	return { userId: user.id, coupleId };
}

/** The signed-in person, for requests about an upload they started. */
export function uploaderId(locals: App.Locals, request: Request, url: URL): string {
	if (!locals.user) error(401, 'Sign in first');
	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) error(403, 'Cross-site upload');
	return locals.user.id;
}
