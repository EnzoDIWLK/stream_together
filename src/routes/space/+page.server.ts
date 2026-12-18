import { fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { parseInviteCode } from '#lib/invite-code.js';
import { acceptInvite } from '#lib/server/accounts.js';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { field } from '#lib/server/form.js';
import { spaceChanged } from '#lib/server/space-events.js';
import { freeHours, nextVisit, upcomingPlans, watchlist } from '#lib/server/together.js';
import { spaceActions, spaceOf } from './actions';
import type { Actions, PageServerLoad } from './$types';

/** Plans stay listed for 3 hours after they start, so tonight's call doesn't vanish mid-call. */
const KEEP_PAST_MS = 3 * 60 * 60 * 1000;

export const load: PageServerLoad = (event) => {
	const space = spaceOf(event);
	const now = Date.now();
	const ids = [space.me.id, ...(space.partner ? [space.partner.id] : [])];
	return {
		space,
		plans: upcomingPlans(db(), space.id, now - KEEP_PAST_MS),
		nextVisit: nextVisit(db(), space.id, now),
		films: watchlist(db(), space.id),
		freeHours: freeHours(db(), ids)
	};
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
		spaceChanged(result.spaceId);
		redirect(303, localizeHref('/space'));
	},
	...spaceActions
};
