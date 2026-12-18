import { fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { acceptInvite, readInvite, signUp } from '#lib/server/accounts.js';
import { signUpLimiter, startSession } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { field } from '#lib/server/form.js';
import { spaceChanged } from '#lib/server/space-events.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const invite = url.searchParams.get('invite');
	if (locals.user) redirect(303, localizeHref(invite ? `/join/${invite}` : '/space'));
	const found = invite ? readInvite(db(), invite) : null;
	return {
		invite,
		inviterName: found?.ok ? found.inviterName : null,
		timeZones: Intl.supportedValuesOf('timeZone')
	};
};

export const actions: Actions = {
	default: async ({ request, cookies, getClientAddress }) => {
		const form = await request.formData();
		const values = {
			email: field(form, 'email'),
			password: field(form, 'password'),
			name: field(form, 'name'),
			timeZone: field(form, 'timeZone')
		};
		const invite = field(form, 'invite');
		if (!signUpLimiter.attempt(getClientAddress())) {
			return fail(429, {
				errors: [],
				limited: true,
				email: values.email,
				name: values.name,
				timeZone: values.timeZone
			});
		}
		const result = await signUp(db(), values);
		if (!result.ok) {
			return fail(400, {
				errors: result.errors,
				email: values.email,
				name: values.name,
				timeZone: values.timeZone
			});
		}
		startSession(cookies, result.userId);
		if (invite) {
			const joined = acceptInvite(db(), result.userId, invite);
			if (!joined.ok) redirect(303, localizeHref(`/join/${invite}`));
			spaceChanged(joined.spaceId);
		}
		redirect(303, localizeHref('/space'));
	}
};
