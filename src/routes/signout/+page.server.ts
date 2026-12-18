import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { db } from '#lib/server/db.js';
import { deleteSession, SESSION_COOKIE } from '#lib/server/sessions.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => redirect(303, localizeHref('/'));

export const actions: Actions = {
	default: ({ cookies }) => {
		const token = cookies.get(SESSION_COOKIE);
		if (token) deleteSession(db(), token);
		cookies.delete(SESSION_COOKIE, { path: '/' });
		redirect(303, localizeHref('/'));
	}
};
