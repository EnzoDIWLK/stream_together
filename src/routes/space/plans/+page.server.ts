import { db } from '#lib/server/db.js';
import { freeHours, pastPlans, upcomingPlans } from '#lib/server/together.js';
import { spaceActions, spaceOf } from '../actions';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => {
	const space = spaceOf(event);
	const now = Date.now();
	const ids = [space.me.id, ...(space.partner ? [space.partner.id] : [])];
	return {
		space,
		plans: upcomingPlans(db(), space.id, now - 3 * 3600 * 1000),
		past: pastPlans(db(), space.id, now - 3 * 3600 * 1000),
		freeHours: freeHours(db(), ids)
	};
};

export const actions: Actions = { ...spaceActions };
