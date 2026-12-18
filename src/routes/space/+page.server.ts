import { error, fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { parseInviteCode } from '#lib/invite-code.js';
import { acceptInvite, getSpace } from '#lib/server/accounts.js';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { field } from '#lib/server/form.js';
import { spaceChanged } from '#lib/server/space-events.js';
import {
	addFilm,
	addPlan,
	cleanTitle,
	deletePlan,
	freeHours,
	isPlanKind,
	nextVisit,
	removeFilm,
	setFreeHours,
	setWatched,
	upcomingPlans,
	validFreeHours,
	watchlist
} from '#lib/server/together.js';
import { zonedTimeToUtc } from '#lib/time/dual-time.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/** Plans stay listed for 3 hours after they start, so tonight's call doesn't vanish mid-call. */
const KEEP_PAST_MS = 3 * 60 * 60 * 1000;

function spaceOf({ locals, url }: Pick<RequestEvent, 'locals' | 'url'>) {
	const user = requireUser(locals, url);
	const space = getSpace(db(), user.id);
	if (!space) error(500, 'Space missing');
	return space;
}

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

	/** Adds a plan. Its time is read in the clock chosen in the form: mine or my partner's. */
	addPlan: async (event) => {
		const space = spaceOf(event);
		const form = await event.request.formData();
		const kind = field(form, 'kind');
		const title = cleanTitle(field(form, 'title'));
		const zone =
			field(form, 'zone') === 'partner' && space.partner
				? space.partner.timeZone
				: space.me.timeZone;
		const startsAt = zonedTimeToUtc(field(form, 'when'), zone);
		const values = { kind, title: field(form, 'title'), when: field(form, 'when') };
		if (!isPlanKind(kind)) return fail(400, { plan: { ...values, problem: 'kind' as const } });
		if (!title) return fail(400, { plan: { ...values, problem: 'title' as const } });
		if (startsAt === null) return fail(400, { plan: { ...values, problem: 'when' as const } });
		addPlan(db(), space.id, space.me.id, { kind, title, startsAt });
		spaceChanged(space.id);
		return { planAdded: true };
	},

	deletePlan: async (event) => {
		const space = spaceOf(event);
		if (deletePlan(db(), space.id, field(await event.request.formData(), 'id'))) {
			spaceChanged(space.id);
		}
	},

	addFilm: async (event) => {
		const space = spaceOf(event);
		const raw = field(await event.request.formData(), 'title');
		const title = cleanTitle(raw);
		if (!title) return fail(400, { film: { title: raw, problem: 'title' as const } });
		addFilm(db(), space.id, space.me.id, title);
		spaceChanged(space.id);
		return { filmAdded: true };
	},

	watched: async (event) => {
		const space = spaceOf(event);
		const form = await event.request.formData();
		if (setWatched(db(), space.id, field(form, 'id'), field(form, 'watched') === 'yes')) {
			spaceChanged(space.id);
		}
	},

	removeFilm: async (event) => {
		const space = spaceOf(event);
		if (removeFilm(db(), space.id, field(await event.request.formData(), 'id'))) {
			spaceChanged(space.id);
		}
	},

	/** My usual free hours, in my own time. */
	freeHours: async (event) => {
		const space = spaceOf(event);
		const form = await event.request.formData();
		const from = Number(field(form, 'from'));
		const to = Number(field(form, 'to'));
		if (!validFreeHours(from, to)) return fail(400, { hoursProblem: true });
		setFreeHours(db(), space.me.id, { from, to });
		spaceChanged(space.id);
	}
};
