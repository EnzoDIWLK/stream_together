import { db } from '#lib/server/db.js';
import { reviews, watchlist } from '#lib/server/together.js';
import { spaceActions, spaceOf } from '../actions';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => {
	const space = spaceOf(event);
	return { space, films: watchlist(db(), space.id), reviews: reviews(db(), space.id) };
};

export const actions: Actions = { ...spaceActions };
