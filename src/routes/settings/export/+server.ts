import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.js';
import { exportData } from '#lib/server/settings.js';
import type { RequestHandler } from './$types';

/** Downloads everything Gongchanjuan keeps about you and your space, as JSON. */
export const GET: RequestHandler = ({ locals }) => {
	if (!locals.user) error(401, 'Sign in first');
	const data = exportData(db(), locals.user.id);
	if (!data) error(404, 'No account');
	const day = new Date().toISOString().slice(0, 10);
	return new Response(JSON.stringify(data, null, 2), {
		headers: {
			'content-type': 'application/json; charset=utf-8',
			'content-disposition': `attachment; filename="gongchanjuan-data-${day}.json"`,
			'cache-control': 'no-store'
		}
	});
};
