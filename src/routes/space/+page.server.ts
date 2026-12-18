import { error, fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { parseInviteCode } from '#lib/invite-code.js';
import { acceptInvite, getSpace } from '#lib/server/accounts.js';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { field } from '#lib/server/form.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals, url);
	const space = getSpace(db(), user.id);
	if (!space) error(500, 'Space missing');
	return { space };
};

export const actions: Actions = {
	/** Joins the partner's space from a pasted invite link or code. */
	join: async ({ locals, url, request }) => {
		const user = requireUser(locals, url);
		const pasted = field(await request.formData(), 'link');
		const code = parseInviteCode(pasted);
		if (!code) return fail(400, { link: pasted, problem: 'invalid' as const });
		const result = acceptInvite(db(), user.id, code);
		if (!result.ok) return fail(409, { link: pasted, problem: result.problem });
		redirect(303, localizeHref('/space'));
	}
};
