import { redirect, type Cookies } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { db } from './db';
import { RateLimiter } from './rate-limit';
import { createSession, SESSION_COOKIE, type SessionUser } from './sessions';

/** 10 sign-in attempts per email and per address every 15 minutes. */
export const signInLimiter = new RateLimiter(10, 15 * 60 * 1000);

/** 5 new accounts per address every hour (SIGNUP_LIMIT_PER_HOUR changes it, e.g. for tests). */
export const signUpLimiter = new RateLimiter(
	Number(process.env.SIGNUP_LIMIT_PER_HOUR ?? 5),
	60 * 60 * 1000
);

export function startSession(cookies: Cookies, userId: string) {
	const { token, expiresAt } = createSession(db(), userId);
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		expires: new Date(expiresAt)
	});
}

/** The signed-in person, or a redirect to sign in that comes back here afterwards. */
export function requireUser(locals: App.Locals, url: URL): SessionUser {
	if (locals.user) return locals.user;
	const back = encodeURIComponent(url.pathname + url.search);
	redirect(303, localizeHref(`/signin?next=${back}`));
}

/** Only redirect to paths on this site after signing in. */
export function safeNext(next: string | null, fallback = '/space'): string {
	return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\')
		? next
		: fallback;
}
