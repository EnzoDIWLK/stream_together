import { fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { acceptInvite, readInvite } from '#lib/server/accounts.js';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { spaceChanged } from '#lib/server/space-events.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const invite = readInvite(db(), params.code);
	return {
		code: params.code,
		signedIn: !!locals.user,
		inviterName: invite.ok ? invite.inviterName : null,
		problem: invite.ok ? null : invite.problem
	};
};

export const actions: Actions = {
	default: ({ params, locals, url }) => {
		const user = requireUser(locals, url);
		const result = acceptInvite(db(), user.id, params.code);
		if (!result.ok) return fail(409, { problem: result.problem });
		spaceChanged(result.spaceId);
		redirect(303, localizeHref('/space'));
	}
};
