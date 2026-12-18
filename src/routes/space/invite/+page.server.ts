import { fail, redirect } from '@sveltejs/kit';
import { renderSVG } from 'uqr';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { createInvite, getSpace } from '#lib/server/accounts.js';
import { requireUser } from '#lib/server/auth.js';
import { db } from '#lib/server/db.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals, url);
	if (getSpace(db(), user.id)?.partner) redirect(303, localizeHref('/space'));
	return {};
};

export const actions: Actions = {
	default: ({ locals, url }) => {
		const user = requireUser(locals, url);
		const invite = createInvite(db(), user.id);
		if (!invite) return fail(409, { full: true });
		const link = new URL(localizeHref(`/join/${invite.code}`), url.origin).href;
		// The QR code is drawn on the server from our own link: no third-party service sees it.
		return { link, qr: renderSVG(link, { border: 1 }), expiresAt: invite.expiresAt };
	}
};
