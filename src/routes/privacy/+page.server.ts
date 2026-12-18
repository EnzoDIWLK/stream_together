import type { PageServerLoad } from './$types';

/** The privacy contact, from CONTACT_EMAIL on the server (set in deploy/.env). */
export const load: PageServerLoad = () => ({
	contact: process.env.CONTACT_EMAIL?.trim() || null
});
