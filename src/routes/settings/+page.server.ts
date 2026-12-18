import { error, fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { getSpace } from '#lib/server/accounts.js';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { field } from '#lib/server/form.js';
import { RateLimiter } from '#lib/server/rate-limit.js';
import { SESSION_COOKIE } from '#lib/server/sessions.js';
import {
	changePassword,
	deleteAccount,
	IMPORT_MAX_BYTES,
	importData,
	setSkyMode,
	skyMode,
	updateProfile
} from '#lib/server/settings.js';
import { spaceChanged } from '#lib/server/space-events.js';
import type { Actions, PageServerLoad } from './$types';

/** Password checks on this page: 10 every 15 minutes per account. */
const passwordLimiter = new RateLimiter(10, 15 * 60 * 1000);

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals, url);
	const space = getSpace(db(), user.id);
	if (!space) error(500, 'Space missing');
	return {
		me: { name: space.me.name, email: user.email, timeZone: space.me.timeZone },
		partnerName: space.partner?.name ?? null,
		sky: skyMode(db(), user.id),
		timeZones: Intl.supportedValuesOf('timeZone')
	};
};

export const actions: Actions = {
	profile: async ({ locals, url, request }) => {
		const user = requireUser(locals, url);
		const form = await request.formData();
		const values = { name: field(form, 'name'), timeZone: field(form, 'timeZone') };
		const errors = updateProfile(db(), user.id, values);
		if (errors.length) return fail(400, { profile: { ...values, errors } });
		const space = getSpace(db(), user.id);
		if (space) spaceChanged(space.id);
		return { profileSaved: true };
	},

	/** How the windows draw the sun and moon. */
	sky: async ({ locals, url, request }) => {
		const user = requireUser(locals, url);
		setSkyMode(
			db(),
			user.id,
			field(await request.formData(), 'sky') === 'real' ? 'real' : 'simple'
		);
		return { skySaved: true };
	},

	password: async ({ locals, url, request, cookies }) => {
		const user = requireUser(locals, url);
		if (!passwordLimiter.attempt(user.id)) {
			return fail(429, { password: { problem: 'limited' as const } });
		}
		const form = await request.formData();
		const problem = await changePassword(
			db(),
			user.id,
			field(form, 'current'),
			field(form, 'next'),
			cookies.get(SESSION_COOKIE) ?? null
		);
		if (problem) return fail(400, { password: { problem } });
		passwordLimiter.reset(user.id);
		return { passwordSaved: true };
	},

	/** Adds the plans, films and free hours of a "Download my data" file to my space. */
	import: async ({ locals, url, request }) => {
		const user = requireUser(locals, url);
		const file = (await request.formData()).get('file');
		if (!(file instanceof File) || file.size === 0) {
			return fail(400, { upload: { problem: 'missing' as const } });
		}
		if (file.size > IMPORT_MAX_BYTES) return fail(413, { upload: { problem: 'large' as const } });
		let parsed: unknown;
		try {
			parsed = JSON.parse(await file.text());
		} catch {
			return fail(400, { upload: { problem: 'invalid' as const } });
		}
		const result = importData(db(), user.id, parsed);
		if (!result) return fail(400, { upload: { problem: 'invalid' as const } });
		const space = getSpace(db(), user.id);
		if (space) spaceChanged(space.id);
		return { imported: result };
	},

	delete: async ({ locals, url, request, cookies }) => {
		const user = requireUser(locals, url);
		if (!passwordLimiter.attempt(user.id)) {
			return fail(429, { remove: { problem: 'limited' as const } });
		}
		const result = await deleteAccount(db(), user.id, field(await request.formData(), 'password'));
		if (!result) return fail(400, { remove: { problem: 'wrong' as const } });
		if (result.partnerSpace) spaceChanged(result.partnerSpace);
		cookies.delete(SESSION_COOKIE, { path: '/' });
		redirect(303, localizeHref('/?deleted=1'));
	}
};
