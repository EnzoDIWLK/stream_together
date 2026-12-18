import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	parseClientMessage,
	startRealtimeServer,
	type RealtimeServer,
	type ServerMessage
} from './server';

let server: RealtimeServer;
const sockets: WebSocket[] = [];

beforeEach(async () => {
	server = await startRealtimeServer(0, () => 1_000_000);
});
afterEach(async () => {
	for (const ws of sockets.splice(0)) ws.close();
	await server.close();
});

/** Opens a client and collects every message it receives. */
async function client() {
	const ws = new WebSocket(`ws://127.0.0.1:${server.port}`);
	sockets.push(ws);
	const inbox: ServerMessage[] = [];
	const waiters: Array<() => void> = [];
	ws.addEventListener('message', (e) => {
		inbox.push(JSON.parse(String(e.data)) as ServerMessage);
		waiters.splice(0).forEach((w) => w());
	});
	await new Promise((r) => ws.addEventListener('open', r, { once: true }));
	const next = async <T extends ServerMessage['t']>(
		t: T
	): Promise<Extract<ServerMessage, { t: T }>> => {
		for (;;) {
			const i = inbox.findIndex((m) => m.t === t);
			if (i >= 0) return inbox.splice(i, 1)[0] as Extract<ServerMessage, { t: T }>;
			await new Promise<void>((r) => waiters.push(r));
		}
	};
	return { send: (m: unknown) => ws.send(JSON.stringify(m)), next };
}

describe('realtime server', () => {
	it('answers clock pings with the server time', async () => {
		const a = await client();
		a.send({ t: 'ping', id: 1, c: 42 });
		expect(await a.next('pong')).toEqual({ t: 'pong', id: 1, c: 42, s: 1_000_000 });
	});

	it('introduces partners and shares one anchor with both', async () => {
		const a = await client();
		a.send({ t: 'join', room: 'enzo-lin', name: 'Enzo' });
		const welcomeA = await a.next('welcome');
		expect(welcomeA.peers).toEqual([]);

		const b = await client();
		b.send({ t: 'join', room: 'enzo-lin', name: 'Lin' });
		const welcomeB = await b.next('welcome');
		expect(welcomeB.peers.map((p) => p.name)).toEqual(['Enzo']);
		expect((await a.next('peer-joined')).peer.name).toBe('Lin');

		a.send({ t: 'control', action: 'play', pos: 2530, at: 1_000_500 });
		const anchor = { playing: true, pos: 2530, at: 1_000_500, by: welcomeA.you.id };
		expect((await a.next('control')).anchor).toEqual(anchor);
		expect((await b.next('control')).anchor).toEqual(anchor);
	});

	it('gives a rejoining partner the current anchor', async () => {
		const a = await client();
		a.send({ t: 'join', room: 'room-1', name: 'A' });
		await a.next('welcome');
		a.send({ t: 'control', action: 'pause', pos: 60, at: 1_000_000 });
		await a.next('control');
		const b = await client();
		b.send({ t: 'join', room: 'room-1', name: 'B' });
		expect((await b.next('welcome')).anchor).toMatchObject({ playing: false, pos: 60 });
	});

	it('keeps rooms to two people', async () => {
		for (const name of ['A', 'B']) {
			const c = await client();
			c.send({ t: 'join', room: 'room-2', name });
			await c.next('welcome');
		}
		const c = await client();
		c.send({ t: 'join', room: 'room-2', name: 'C' });
		expect(await c.next('error')).toEqual({ t: 'error', code: 'room-full' });
	});

	it('refuses actions scheduled far from the server clock', async () => {
		const a = await client();
		a.send({ t: 'join', room: 'room-3', name: 'A' });
		await a.next('welcome');
		a.send({ t: 'control', action: 'play', pos: 0, at: 1_000_000 + 60_000 });
		expect(await a.next('error')).toEqual({ t: 'error', code: 'bad-message' });
	});
});

describe('parseClientMessage', () => {
	it('rejects malformed input', () => {
		expect(parseClientMessage('not json')).toBeNull();
		expect(parseClientMessage(JSON.stringify({ t: 'join', room: 'A B', name: 'x' }))).toBeNull();
		expect(
			parseClientMessage(JSON.stringify({ t: 'control', action: 'play', pos: -1, at: 0 }))
		).toBeNull();
	});
	it('accepts film fingerprints and rejects malformed ones', () => {
		const media = {
			t: 'media',
			duration: 7084,
			ready: true,
			checking: false,
			fingerprint: `123:${'a'.repeat(64)}`,
			frames: ['0123456789abcdef']
		};
		expect(parseClientMessage(JSON.stringify(media))).toEqual(media);
		expect(parseClientMessage(JSON.stringify({ ...media, fingerprint: 'nope' }))).toBeNull();
		expect(parseClientMessage(JSON.stringify({ ...media, frames: ['xyz'] }))).toBeNull();
		expect(parseClientMessage(JSON.stringify({ t: 'media', duration: 1, ready: false }))).toEqual({
			t: 'media',
			duration: 1,
			ready: false,
			checking: false,
			fingerprint: null,
			frames: null
		});
	});
	it('trims and limits names', () => {
		expect(parseClientMessage(JSON.stringify({ t: 'join', room: 'abcd', name: '  ' }))).toEqual({
			t: 'join',
			room: 'abcd',
			name: 'Guest'
		});
	});
});
