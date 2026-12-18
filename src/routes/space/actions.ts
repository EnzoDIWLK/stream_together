import { error, fail } from '@sveltejs/kit';
import { getSpace } from '#lib/server/accounts.js';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import { field } from '#lib/server/form.js';
import { spaceChanged } from '#lib/server/space-events.js';
import {
	addFilm,
	addPlan,
	cleanTitle,
	deletePlan,
	isPlanKind,
	removeFilm,
	setFreeHours,
	setReview,
	setWatched,
	updatePlan,
	validFreeHours
} from '#lib/server/together.js';
import { zonedTimeToUtc } from '#lib/time/dual-time.js';
import type { RequestEvent } from '@sveltejs/kit';

/** The signed-in person's space, or a redirect to sign in. */
export function spaceOf({ locals, url }: Pick<RequestEvent, 'locals' | 'url'>) {
	const user = requireUser(locals, url);
	const space = getSpace(db(), user.id);
	if (!space) error(500, 'Space missing');
	return space;
}

/**
 * Form actions shared by Your space, Plans and the watch list: every change tells the space's
 * open pages to refresh.
 */
export const spaceActions = {
	/** Adds a plan. Its time is read in the clock chosen in the form: mine or my partner's. */
	addPlan: async (event: RequestEvent) => {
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
		const id = field(form, 'id');
		if (id) updatePlan(db(), space.id, id, { kind, title, startsAt });
		else addPlan(db(), space.id, space.me.id, { kind, title, startsAt });
		spaceChanged(space.id);
		return { planAdded: true };
	},

	deletePlan: async (event: RequestEvent) => {
		const space = spaceOf(event);
		if (deletePlan(db(), space.id, field(await event.request.formData(), 'id'))) {
			spaceChanged(space.id);
		}
	},

	addFilm: async (event: RequestEvent) => {
		const space = spaceOf(event);
		const raw = field(await event.request.formData(), 'title');
		const title = cleanTitle(raw);
		if (!title) return fail(400, { film: { title: raw, problem: 'title' as const } });
		addFilm(db(), space.id, space.me.id, title);
		spaceChanged(space.id);
		return { filmAdded: true };
	},

	watched: async (event: RequestEvent) => {
		const space = spaceOf(event);
		const form = await event.request.formData();
		if (setWatched(db(), space.id, field(form, 'id'), field(form, 'watched') === 'yes')) {
			spaceChanged(space.id);
		}
	},

	removeFilm: async (event: RequestEvent) => {
		const space = spaceOf(event);
		if (removeFilm(db(), space.id, field(await event.request.formData(), 'id'))) {
			spaceChanged(space.id);
		}
	},

	/** My usual free hours, in my own time. */
	freeHours: async (event: RequestEvent) => {
		const space = spaceOf(event);
		const form = await event.request.formData();
		const from = Number(field(form, 'from'));
		const to = Number(field(form, 'to'));
		if (!validFreeHours(from, to)) return fail(400, { hoursProblem: true });
		setFreeHours(db(), space.me.id, { from, to });
		spaceChanged(space.id);
	},

	/** My rating (1–5) and note for a film of the watch list. */
	review: async (event: RequestEvent) => {
		const space = spaceOf(event);
		const form = await event.request.formData();
		const rating = Number(field(form, 'rating'));
		setReview(db(), space.id, field(form, 'id'), space.me.id, {
			rating: rating >= 1 && rating <= 5 ? rating : null,
			note: field(form, 'note')
		});
		spaceChanged(space.id);
		return { reviewSaved: field(form, 'id') };
	}
};
