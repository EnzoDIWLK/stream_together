import { error, fail } from '@sveltejs/kit';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { isAdmin, libraryFilms, maxFilmBytes } from '#lib/server/films.js';
import { importFromInbox, inboxFiles } from '#lib/server/inbox.js';
import type { Actions, PageServerLoad } from './$types';

function requireAdmin(locals: App.Locals, url: URL) {
	const user = requireUser(locals, url);
	if (!isAdmin(user.email)) error(404, 'Not found');
	return user;
}

/** The film library, for admins (ADMIN_EMAILS). Everyone else gets a plain 404. */
export const load: PageServerLoad = ({ locals, url }) => {
	requireAdmin(locals, url);
	const films = libraryFilms(db());
	return {
		films,
		total: films.reduce((sum, f) => sum + f.size, 0),
		maxBytes: maxFilmBytes(),
		inbox: inboxFiles()
	};
};

export const actions: Actions = {
	/** Adds a film from the inbox folder to the library. */
	import: async ({ locals, request, url }) => {
		const user = requireAdmin(locals, url);
		const form = await request.formData();
		const text = (key: string) => {
			const value = form.get(key);
			return typeof value === 'string' ? value : '';
		};
		const name = text('name');
		const result = await importFromInbox(db(), {
			name,
			title: text('title'),
			userId: user.id
		});
		if ('problem' in result) return fail(400, { inboxProblem: result.problem, name });
		return { imported: result.title };
	}
};
