import { fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { signIn } from '#lib/server/accounts.js';
import { safeNext, signInLimiter, startSession } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { field } from '#lib/server/form.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const invite = url.searchParams.get('invite');
	if (locals.user)
		redirect(
			303,
			localizeHref(invite ? `/join/${invite}` : safeNext(url.searchParams.get('next')))
		);
	return { invite, next: url.searchParams.get('next') };
};

export const actions: Actions = {
	default: async ({ request, cookies, getClientAddress }) => {
		const form = await request.formData();
		const email = field(form, 'email').trim().toLowerCase();
		const password = field(form, 'password');
		const invite = field(form, 'invite');
		const next = field(form, 'next');

		if (
			!signInLimiter.attempt(`email:${email}`) ||
			!signInLimiter.attempt(`ip:${getClientAddress()}`)
		) {
			return fail(429, { email, error: 'limited' as const });
		}
		const userId = await signIn(db(), email, password);
		if (!userId) return fail(400, { email, error: 'failed' as const });

		signInLimiter.reset(`email:${email}`);
		startSession(cookies, userId);
		redirect(303, localizeHref(invite ? `/join/${invite}` : safeNext(next)));
	}
};
