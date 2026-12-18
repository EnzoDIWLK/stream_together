import { error } from '@sveltejs/kit';
import { getSpace } from '#lib/server/accounts.js';
import { db } from '#lib/server/db.js';
import { onSpaceChange } from '#lib/server/space-events.js';
import type { RequestHandler } from './$types';

/** A comment line every 25 s keeps proxies and phone networks from closing a quiet stream. */
const KEEP_ALIVE_MS = 25_000;

/**
 * Server-sent events for "Your space": one "change" event whenever either person changes
 * something. The page then reloads its data. Nothing private travels in the event itself.
 */
export const GET: RequestHandler = ({ locals, request }) => {
	if (!locals.user) error(401, 'Sign in first');
	const space = getSpace(db(), locals.user.id);
	if (!space) error(404, 'No space');

	const encoder = new TextEncoder();
	let stop = () => {};
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const send = (text: string) => controller.enqueue(encoder.encode(text));
			// Ask the browser to wait 3 s before reconnecting after a drop.
			send('retry: 3000\n\n');
			const unsubscribe = onSpaceChange(space.id, () => send('data: change\n\n'));
			const keepAlive = setInterval(() => send(': ping\n\n'), KEEP_ALIVE_MS);
			stop = () => {
				clearInterval(keepAlive);
				unsubscribe();
			};
			request.signal.addEventListener('abort', () => {
				stop();
				try {
					controller.close();
				} catch {
					// Already closed.
				}
			});
		},
		cancel() {
			stop();
		}
	});

	return new Response(stream, {
		headers: {
			'content-type': 'text/event-stream; charset=utf-8',
			'cache-control': 'no-store',
			'x-accel-buffering': 'no'
		}
	});
};
