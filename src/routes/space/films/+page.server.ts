import { db } from '#lib/server/db.js';
import { libraryFilms, spaceFilms } from '#lib/server/films.js';
import { spaceOf } from '../actions';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = (event) => {
	const space = spaceOf(event);
	return { space, library: libraryFilms(db()), shared: spaceFilms(db(), space.id) };
};
