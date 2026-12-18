import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { startRealtimeServer, type RealtimeServer } from '../../../realtime/server';
import { createTicket } from '../../../realtime/ticket';

const SECRET = 'test-secret';
const start = () =>
	startRealtimeServer(0, Date.now, { stun: [], turn: [], secret: null, ttlSeconds: 0 }, SECRET);
import { RoomSession } from './room-session.svelte';

/** Just enough of <video> for the session: position, play/pause, and when each happened. */
class FakeVideo extends EventTarget {
	readyState = 4;
	duration = 7_200;
	currentTime = 0;
	paused = true;
	seeking = false;
	playbackRate = 1;
	startedAt: number | null = null;
	pausedAt: number | null = null;
	play() {
		this.paused = false;
		this.startedAt = Date.now();
		return Promise.resolve();
	}
	pause() {
		this.paused = true;
		this.pausedAt = Date.now();
	}
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(check: () => boolean, timeout = 4_000) {
	const end = Date.now() + timeout;
	while (!check()) {
		if (Date.now() > end) throw new Error('timed out');
		await wait(20);
	}
}

let server: RealtimeServer;
const sessions: RoomSession[] = [];

beforeAll(() => {
	// Node has WebSocket but no DOM; the session only needs this constant.
	(globalThis as Record<string, unknown>).HTMLMediaElement ??= {
		HAVE_METADATA: 1,
		HAVE_FUTURE_DATA: 3
	};
});
afterEach(async () => {
	sessions.splice(0).forEach((s) => s.disconnect());
	await server?.close();
});

async function join(room: string, name: string) {
	const session = new RoomSession();
	const video = new FakeVideo();
	sessions.push(session);
	session.connect(`ws://127.0.0.1:${server.port}`, room, {
		ticket: () => Promise.resolve(createTicket({ room, user: name, name }, SECRET))
	});
	session.attach(video as unknown as HTMLVideoElement);
	await until(() => session.status === 'connected' && session.clock !== null);
	return { session, video };
}

describe('RoomSession with a real realtime server', () => {
	it('stops, without retrying, when the site gives no ticket', async () => {
		server = await start();
		const session = new RoomSession();
		sessions.push(session);
		session.connect(`ws://127.0.0.1:${server.port}`, 'locked-room', {
			ticket: () => Promise.resolve(null)
		});
		await until(() => session.status === 'denied');
		await wait(1_500);
		expect(session.status).toBe('denied');
	});

	it('starts and pauses both films together, on the same frame', async () => {
		server = await start();
		const enzo = await join('sync-test', 'Enzo');
		const vicky = await join('sync-test', 'Vicky');
		await until(() => enzo.session.peers[0]?.name === 'Vicky');

		// Vicky is 10 s further into the film; Enzo presses play at 42:10.
		enzo.video.currentTime = 2530;
		vicky.video.currentTime = 2540;
		enzo.session.play();

		await until(() => enzo.video.startedAt !== null && vicky.video.startedAt !== null);
		expect(Math.abs((enzo.video.startedAt ?? 0) - (vicky.video.startedAt ?? 0))).toBeLessThan(60);
		expect(vicky.video.currentTime).toBeCloseTo(2530, 1);
		expect(enzo.session.anchor).toMatchObject({ playing: true, pos: 2530 });

		vicky.session.pause();
		await until(() => enzo.video.pausedAt !== null && vicky.video.pausedAt !== null);
		expect(Math.abs((enzo.video.pausedAt ?? 0) - (vicky.video.pausedAt ?? 0))).toBeLessThan(60);
		expect(enzo.session.anchor?.playing).toBe(false);
		expect(vicky.session.anchor?.pos).toBe(enzo.session.anchor?.pos);
	});

	it('pauses both when one video stalls, and resumes both when it recovers', async () => {
		server = await start();
		const enzo = await join('stall-test', 'Enzo');
		const vicky = await join('stall-test', 'Vicky');
		await until(() => enzo.session.peers.length > 0);
		enzo.session.play();
		await until(() => !enzo.video.paused && !vicky.video.paused);

		// Vicky's connection can't keep up: her video stalls for longer than the grace period.
		vicky.video.readyState = 2;
		vicky.video.dispatchEvent(new Event('waiting'));
		await until(() => enzo.video.paused && vicky.video.paused);
		expect(enzo.session.anchor).toMatchObject({
			playing: false,
			reason: 'buffering',
			by: vicky.session.me?.id
		});

		// It catches up: both start again on their own.
		vicky.video.readyState = 4;
		vicky.video.dispatchEvent(new Event('canplay'));
		await until(() => !enzo.video.paused && !vicky.video.paused);
		expect(enzo.session.anchor).toMatchObject({ playing: true, reason: 'user' });
	});

	it('ignores a short hiccup', async () => {
		server = await start();
		const enzo = await join('hiccup-test', 'Enzo');
		await join('hiccup-test', 'Vicky');
		enzo.session.play();
		await until(() => !enzo.video.paused);
		enzo.video.readyState = 2;
		enzo.video.dispatchEvent(new Event('waiting'));
		await wait(200);
		enzo.video.readyState = 4;
		enzo.video.dispatchEvent(new Event('canplay'));
		await wait(900);
		expect(enzo.session.anchor?.playing).toBe(true);
	});

	it('tells each side about the other side’s film', async () => {
		server = await start();
		const enzo = await join('media-test', 'Enzo');
		const vicky = await join('media-test', 'Vicky');
		await until(() => vicky.session.peers.length > 0);
		const media = {
			duration: 7_084,
			ready: true,
			checking: false,
			fingerprint: null,
			frames: null
		};
		enzo.session.setMedia(media);
		await until(() => vicky.session.peerMedia[enzo.session.me?.id ?? ''] !== undefined);
		expect(vicky.session.peerMedia[enzo.session.me?.id ?? '']).toEqual(media);
	});
});
