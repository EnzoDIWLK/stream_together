import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import {
	iceServersFor,
	parseClientMessage,
	startRealtimeServer,
	type RealtimeServer,
	type ServerMessage
} from './server';
import { createTicket } from './ticket';

const SECRET = 'test-secret';
/** A join message with a valid ticket, as the site would issue it (server clock: 1 000 000). */
const joinMsg = (room: string, name: string, user = name) => ({
	t: 'join',
	room,
	ticket: createTicket({ room, user, name }, SECRET, 1_000_000)
});

let server: RealtimeServer;
const sockets: WebSocket[] = [];

beforeEach(async () => {
	server = await startRealtimeServer(
		0,
		() => 1_000_000,
		{
			stun: ['stun:turn.test:3478'],
			turn: ['turn:turn.test:3478'],
			secret: 's3cret',
			ttlSeconds: 3600
		},
		SECRET
	);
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
		a.send(joinMsg('enzo-lin', 'Enzo'));
		const welcomeA = await a.next('welcome');
		expect(welcomeA.peers).toEqual([]);

		const b = await client();
		b.send(joinMsg('enzo-lin', 'Lin'));
		const welcomeB = await b.next('welcome');
		expect(welcomeB.peers.map((p) => p.name)).toEqual(['Enzo']);
		expect((await a.next('peer-joined')).peer.name).toBe('Lin');

		a.send({ t: 'control', action: 'play', pos: 2530, at: 1_000_500 });
		const anchor = { playing: true, pos: 2530, at: 1_000_500, by: welcomeA.you.id, reason: 'user' };
		expect((await a.next('control')).anchor).toEqual(anchor);
		expect((await b.next('control')).anchor).toEqual(anchor);
	});

	it('gives a rejoining partner the current anchor', async () => {
		const a = await client();
		a.send(joinMsg('room-1', 'A'));
		await a.next('welcome');
		a.send({ t: 'control', action: 'pause', pos: 60, at: 1_000_000 });
		await a.next('control');
		const b = await client();
		b.send(joinMsg('room-1', 'B'));
		expect((await b.next('welcome')).anchor).toMatchObject({ playing: false, pos: 60 });
	});

	it('passes on why playback paused', async () => {
		const a = await client();
		a.send(joinMsg('room-4', 'A'));
		await a.next('welcome');
		a.send({ t: 'control', action: 'pause', pos: 12, at: 1_000_000, reason: 'buffering' });
		expect((await a.next('control')).anchor).toMatchObject({ playing: false, reason: 'buffering' });
	});

	it('gives joined people TURN credentials, and only them', async () => {
		const a = await client();
		a.send(joinMsg('room-5', 'A'));
		const { iceServers } = await a.next('welcome');
		expect(iceServers[0]).toEqual({ urls: ['stun:turn.test:3478'] });
		expect(iceServers[1]).toMatchObject({
			urls: ['turn:turn.test:3478'],
			username: '4600:lamplight'
		});
	});

	it('refuses people without a ticket for this room', async () => {
		const a = await client();
		a.send({ t: 'join', room: 'room-6', ticket: 'forged.ticket' });
		expect(await a.next('error')).toEqual({ t: 'error', code: 'not-allowed' });
		const b = await client();
		b.send({ ...joinMsg('room-7', 'B'), room: 'room-6' });
		expect(await b.next('error')).toEqual({ t: 'error', code: 'not-allowed' });
	});

	it('lets the same person take over from another tab', async () => {
		const tab1 = await client();
		tab1.send(joinMsg('room-8', 'Enzo'));
		await tab1.next('welcome');
		const lin = await client();
		lin.send(joinMsg('room-8', 'Lin'));
		await lin.next('welcome');
		const tab2 = await client();
		tab2.send(joinMsg('room-8', 'Enzo'));
		const welcome = await tab2.next('welcome');
		expect(welcome.you).toEqual({ id: 'Enzo', name: 'Enzo' });
		expect(welcome.peers.map((p) => p.name)).toEqual(['Lin']);
		expect(await lin.next('peer-left')).toEqual({ t: 'peer-left', id: 'Enzo' });
		expect((await lin.next('peer-joined')).peer.id).toBe('Enzo');
	});

	it('lets up to 4 guests into a guest room, with just a name', async () => {
		const names = ['Ana', 'Ben', 'Chloé', 'Dev'];
		const guests = [];
		for (const name of names) {
			const c = await client();
			c.send({ t: 'join', room: 'g-movie-night-1', name });
			const w = await c.next('welcome');
			expect(w.peers).toHaveLength(guests.length);
			guests.push({ c, id: w.you.id });
		}
		const fifth = await client();
		fifth.send({ t: 'join', room: 'g-movie-night-1', name: 'Eve' });
		expect(await fifth.next('error')).toEqual({ t: 'error', code: 'room-full' });

		// A call message addressed to one guest reaches only that guest.
		const [ana, ben, chloe] = guests;
		ana?.c.send({ t: 'signal', to: ben?.id, data: { hello: 'ben' } });
		expect(await ben?.c.next('signal')).toEqual({
			t: 'signal',
			from: ana?.id,
			data: { hello: 'ben' }
		});
		chloe?.c.send({ t: 'ping', id: 9, c: 0 });
		await chloe?.c.next('pong');
		// Chloé got nothing addressed to Ben (her next message would otherwise be the signal).
		ana?.c.send({ t: 'signal', to: chloe?.id, data: { hello: 'chloé' } });
		expect((await chloe?.c.next('signal'))?.data).toEqual({ hello: 'chloé' });
	});

	it('needs a ticket for a private room, a name alone is not enough', async () => {
		const a = await client();
		a.send({ t: 'join', room: 'warm-lamp-abcdefgh', name: 'Sneaky' });
		expect(await a.next('error')).toEqual({ t: 'error', code: 'not-allowed' });
	});

	it('keeps rooms to two people', async () => {
		for (const name of ['A', 'B']) {
			const c = await client();
			c.send(joinMsg('room-2', name));
			await c.next('welcome');
		}
		const c = await client();
		c.send(joinMsg('room-2', 'C'));
		expect(await c.next('error')).toEqual({ t: 'error', code: 'room-full' });
	});

	it('refuses actions scheduled far from the server clock', async () => {
		const a = await client();
		a.send(joinMsg('room-3', 'A'));
		await a.next('welcome');
		a.send({ t: 'control', action: 'play', pos: 0, at: 1_000_000 + 60_000 });
		expect(await a.next('error')).toEqual({ t: 'error', code: 'bad-message' });
	});
});

describe('iceServersFor', () => {
	it('signs TURN credentials the way coturn expects', () => {
		const [stun, turn] = iceServersFor(
			{ stun: ['stun:x:3478'], turn: ['turns:x:5349'], secret: 'abc', ttlSeconds: 60 },
			10_000
		);
		expect(stun).toEqual({ urls: ['stun:x:3478'] });
		expect(turn?.username).toBe('70:lamplight');
		expect(turn?.credential).toBe(
			createHmac('sha1', 'abc').update('70:lamplight').digest('base64')
		);
	});
	it('leaves TURN out without a secret, and never adds a default STUN server', () => {
		expect(iceServersFor({ stun: [], turn: ['turn:x'], secret: null, ttlSeconds: 60 }, 0)).toEqual(
			[]
		);
	});
});

describe('parseClientMessage', () => {
	it('rejects malformed input', () => {
		expect(parseClientMessage('not json')).toBeNull();
		expect(parseClientMessage(JSON.stringify({ t: 'join', room: 'A B', ticket: 'x' }))).toBeNull();
		expect(parseClientMessage(JSON.stringify({ t: 'join', room: 'abcd' }))).toBeNull();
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
});
