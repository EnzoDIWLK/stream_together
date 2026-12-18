// See https://svelte.dev/docs/kit/types#app.d.ts
import type { SessionUser } from '#lib/server/sessions.js';

declare global {
	namespace App {
		interface Locals {
			/** The signed-in person, or null. */
			user: SessionUser | null;
		}
	}
}

export {};
