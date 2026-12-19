/**
 * Gongchanjuan realtime service.
 *
 * A small WebSocket relay for one movie room per couple (two people at most):
 * - answers clock pings so both browsers agree on a shared clock,
 * - keeps the room's playback "anchor" (where the film was, and at what shared time),
 *   so a reconnecting partner lands at the right spot,
 * - relays media details (file length, ready state) and, later, video-call signalling.
 *
 * It never sees the film itself. Run with: node --experimental-strip-types realtime/server.ts
 */
import { createServer, type Server } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { ticketSecret, verifyTicket } from './ticket.ts';
import {
	isGuestRoom,
	MAX_GUEST_PEERS,
	MAX_PRIVATE_PEERS,
	REACTIONS,
	type Reaction
} from './rooms.ts';

export type { Reaction };

/** Close code sent to a connection replaced by the same person in another tab. */
export const REPLACED = 4000;

/** Where the film is at a given shared-clock time. Both sides derive their position from it. */
export interface Anchor {
	playing: boolean;
	/** Position in the film, in seconds, at `at`. */
	pos: number;
	/** Shared-clock time in ms (server clock) when this anchor takes effect. */
	at: number;
	/** Peer id of whoever pressed the button (or whose video was buffering). */
	by: string;
	/**
	 * Why playback changed: someone pressed a button, a video stalled, or someone pressed play
	 * and everyone gets a short "Ready?" countdown before the film starts at `at`.
	 */
	reason: AnchorReason;
}

export type AnchorReason = 'user' | 'buffering' | 'countdown';

/** A chat line in the room. */
export interface ChatLine {
	id: number;
	from: string;
	name: string;
	text: string;
	/** Server time in ms. */
	at: number;
}

/** Longest chat line, and how many lines a room remembers for people who join later. */
export const CHAT_MAX_LENGTH = 500;
const CHAT_HISTORY = 50;
/** Chat and reactions per person: at most this many in any 10 seconds. */
const CHAT_BURST = 12;
/** An empty room is kept this long, so whoever comes back finds the film where it was. */
export const EMPTY_ROOM_TTL_MS = 12 * 3600 * 1000;

/** One entry of RTCConfiguration.iceServers. */
export interface IceServer {
	urls: string[];
	username?: string;
	credential?: string;
}

export interface IceConfig {
	/** STUN addresses, e.g. stun:turn.example.com:3478. No Google STUN: it is blocked in China. */
	stun: string[];
	/** TURN addresses, e.g. turn:turn.example.com:3478?transport=udp, turns:turn.example.com:5349. */
	turn: string[];
	/** Shared secret, the same as coturn's static-auth-secret. */
	secret: string | null;
	/** How long the TURN credentials stay valid, in seconds. */
	ttlSeconds: number;
}

/** Reads the ICE settings from STUN_URLS, TURN_URLS, TURN_SECRET and TURN_TTL. */
export function iceConfigFromEnv(env: NodeJS.ProcessEnv = process.env): IceConfig {
	const list = (v: string | undefined) =>
		(v ?? '')
			.split(',')
			.map((x) => x.trim())
			.filter(Boolean);
	return {
		stun: list(env.STUN_URLS),
		turn: list(env.TURN_URLS),
		secret: env.TURN_SECRET || null,
		ttlSeconds: Number(env.TURN_TTL ?? 12 * 3600)
	};
}

/**
 * ICE servers for one person. TURN credentials follow coturn's "use-auth-secret" scheme:
 * username "<expiry>:lamplight", credential base64(HMAC-SHA1(secret, username)).
 */
export function iceServersFor(config: IceConfig, nowMs: number): IceServer[] {
	const servers: IceServer[] = [];
	if (config.stun.length) servers.push({ urls: config.stun });
	if (config.turn.length && config.secret) {
		const username = `${Math.floor(nowMs / 1000) + config.ttlSeconds}:lamplight`;
		const credential = createHmac('sha1', config.secret).update(username).digest('base64');
		servers.push({ urls: config.turn, username, credential });
	}
	return servers;
}

export interface MediaInfo {
	/** Film length in seconds. */
	duration: number | null;
	ready: boolean;
	/** True while the browser is still computing the fingerprints below. */
	checking: boolean;
	/** "size:sha256" of a local file (sampled), or null for a link. */
	fingerprint: string | null;
	/** Picture fingerprints (16 hex characters each) at fixed moments of the film. */
	frames: string[] | null;
}

export interface Peer {
	id: string;
	name: string;
}

export type ClientMessage =
	| { t: 'join'; room: string; ticket: string | null; name: string | null }
	| { t: 'ping'; id: number; c: number }
	| {
			t: 'control';
			action: 'play' | 'pause' | 'seek';
			pos: number;
			at: number;
			reason: AnchorReason;
	  }
	| { t: 'chat'; text: string }
	| { t: 'react'; emoji: Reaction }
	| ({ t: 'media' } & MediaInfo)
	| { t: 'signal'; to: string | null; data: unknown };

export type ServerMessage =
	| {
			t: 'welcome';
			you: Peer;
			peers: Peer[];
			anchor: Anchor | null;
			media: Record<string, MediaInfo>;
			iceServers: IceServer[];
			chat: ChatLine[];
	  }
	| { t: 'pong'; id: number; c: number; s: number }
	| { t: 'peer-joined'; peer: Peer }
	| { t: 'peer-left'; id: string }
	| { t: 'control'; anchor: Anchor }
	| { t: 'media'; id: string; media: MediaInfo }
	| { t: 'signal'; from: string; data: unknown }
	| { t: 'chat'; line: ChatLine }
	| { t: 'react'; from: string; emoji: Reaction }
	| { t: 'error'; code: 'room-full' | 'bad-message' | 'not-joined' | 'not-allowed' };

interface Room {
	peers: Map<WebSocket, Peer>;
	anchor: Anchor | null;
	media: Map<string, MediaInfo>;
	chat: ChatLine[];
	nextChatId: number;
	/** Server time when the last person left, or null while someone is in the room. */
	emptySince: number | null;
}

/** Where the film is at `now` for an anchor (no film length here, so no clamping). */
function positionAt(anchor: Anchor, now: number): number {
	return anchor.playing && now > anchor.at ? anchor.pos + (now - anchor.at) / 1000 : anchor.pos;
}

const ROOM_CODE = /^[a-z0-9-]{4,40}$/;
const FINGERPRINT = /^\d{1,16}:[0-9a-f]{64}$/;
const FRAME_PRINT = /^[0-9a-f]{16}$/;
/** A scheduled action may not be further than this from the server clock. */
const MAX_SCHEDULE_SKEW_MS = 30_000;

function send(ws: WebSocket, msg: ServerMessage) {
	if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function isFiniteNumber(v: unknown): v is number {
	return typeof v === 'number' && Number.isFinite(v);
}

/** Validates an incoming message. Returns null for anything malformed. */
export function parseClientMessage(raw: string): ClientMessage | null {
	let m: unknown;
	try {
		m = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof m !== 'object' || m === null) return null;
	const o = m as Record<string, unknown>;
	switch (o.t) {
		case 'join':
			if (typeof o.room !== 'string' || !ROOM_CODE.test(o.room)) return null;
			if (typeof o.ticket === 'string' && o.ticket.length < 2_000) {
				return { t: 'join', room: o.room, ticket: o.ticket, name: null };
			}
			if (typeof o.name === 'string') {
				return {
					t: 'join',
					room: o.room,
					ticket: null,
					name: o.name.trim().slice(0, 32) || 'Guest'
				};
			}
			return null;
		case 'ping':
			return isFiniteNumber(o.id) && isFiniteNumber(o.c) ? { t: 'ping', id: o.id, c: o.c } : null;
		case 'control':
			return (o.action === 'play' || o.action === 'pause' || o.action === 'seek') &&
				isFiniteNumber(o.pos) &&
				o.pos >= 0 &&
				isFiniteNumber(o.at)
				? {
						t: 'control',
						action: o.action,
						pos: o.pos,
						at: o.at,
						reason: o.reason === 'buffering' || o.reason === 'countdown' ? o.reason : 'user'
					}
				: null;
		case 'chat': {
			if (typeof o.text !== 'string') return null;
			const text = o.text.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX_LENGTH);
			return text ? { t: 'chat', text } : null;
		}
		case 'react':
			return typeof o.emoji === 'string' && (REACTIONS as readonly string[]).includes(o.emoji)
				? { t: 'react', emoji: o.emoji as Reaction }
				: null;
		case 'media': {
			const durationOk = o.duration === null || (isFiniteNumber(o.duration) && o.duration >= 0);
			const fingerprintOk =
				o.fingerprint === undefined ||
				o.fingerprint === null ||
				(typeof o.fingerprint === 'string' && FINGERPRINT.test(o.fingerprint));
			const framesOk =
				o.frames === undefined ||
				o.frames === null ||
				(Array.isArray(o.frames) &&
					o.frames.length <= 8 &&
					o.frames.every((f) => typeof f === 'string' && FRAME_PRINT.test(f)));
			if (!durationOk || typeof o.ready !== 'boolean' || !fingerprintOk || !framesOk) return null;
			return {
				t: 'media',
				duration: o.duration as number | null,
				ready: o.ready,
				checking: o.checking === true,
				fingerprint: (o.fingerprint as string | null | undefined) ?? null,
				frames: (o.frames as string[] | null | undefined) ?? null
			};
		}
		case 'signal':
			return 'data' in o
				? { t: 'signal', to: typeof o.to === 'string' ? o.to : null, data: o.data }
				: null;
		default:
			return null;
	}
}

export interface RealtimeServer {
	port: number;
	close: () => Promise<void>;
}

export function startRealtimeServer(
	port = 0,
	now: () => number = Date.now,
	ice: IceConfig = iceConfigFromEnv(),
	secret: string = ticketSecret()
): Promise<RealtimeServer> {
	const rooms = new Map<string, Room>();
	const http: Server = createServer((req, res) => {
		if (req.url === '/health') {
			res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
			return;
		}
		res.writeHead(404).end();
	});
	const wss = new WebSocketServer({ server: http, maxPayload: 16 * 1024 });
	const roomOf = new Map<WebSocket, string>();
	const alive = new WeakMap<WebSocket, boolean>();
	/** Recent chat and reaction times per connection, for the burst limit. */
	const recent = new WeakMap<WebSocket, number[]>();
	const withinBurst = (ws: WebSocket) => {
		const t = now();
		const times = (recent.get(ws) ?? []).filter((x) => t - x < 10_000);
		if (times.length >= CHAT_BURST) return false;
		times.push(t);
		recent.set(ws, times);
		return true;
	};

	const broadcast = (room: Room, msg: ServerMessage, except?: WebSocket) => {
		for (const ws of room.peers.keys()) if (ws !== except) send(ws, msg);
	};

	wss.on('connection', (ws) => {
		alive.set(ws, true);
		ws.on('pong', () => alive.set(ws, true));

		ws.on('message', (data) => {
			const bytes = Array.isArray(data)
				? Buffer.concat(data)
				: data instanceof ArrayBuffer
					? Buffer.from(data)
					: data;
			const text = bytes.toString('utf8');
			const msg = parseClientMessage(text);
			if (!msg) return send(ws, { t: 'error', code: 'bad-message' });

			if (msg.t === 'ping') return send(ws, { t: 'pong', id: msg.id, c: msg.c, s: now() });

			if (msg.t === 'join') {
				if (roomOf.has(ws)) return;
				// Guest rooms: anyone with the link and a name. Private rooms: only the two people
				// of the space that owns the room hold tickets for it.
				const guest = isGuestRoom(msg.room);
				const claims = guest
					? msg.name
						? { user: randomUUID(), name: msg.name }
						: null
					: msg.ticket
						? verifyTicket(msg.ticket, msg.room, secret, now())
						: null;
				if (!claims) return send(ws, { t: 'error', code: 'not-allowed' });
				const room: Room = rooms.get(msg.room) ?? {
					peers: new Map<WebSocket, Peer>(),
					anchor: null,
					media: new Map<string, MediaInfo>(),
					chat: [],
					nextChatId: 1,
					emptySince: null
				};
				room.emptySince = null;
				// The same person opening the room again (another tab, a reload): the new
				// connection takes over and the old one is told why it closed.
				for (const [other, p] of room.peers) {
					if (p.id !== claims.user) continue;
					room.peers.delete(other);
					room.media.delete(p.id);
					roomOf.delete(other);
					broadcast(room, { t: 'peer-left', id: p.id });
					other.close(REPLACED, 'replaced');
				}
				const capacity = guest ? MAX_GUEST_PEERS : MAX_PRIVATE_PEERS;
				if (room.peers.size >= capacity) return send(ws, { t: 'error', code: 'room-full' });
				const peer: Peer = { id: claims.user, name: claims.name };
				const others = [...room.peers.values()];
				room.peers.set(ws, peer);
				rooms.set(msg.room, room);
				roomOf.set(ws, msg.room);
				send(ws, {
					t: 'welcome',
					you: peer,
					peers: others,
					anchor: room.anchor,
					media: Object.fromEntries(room.media),
					iceServers: iceServersFor(ice, now()),
					chat: room.chat
				});
				broadcast(room, { t: 'peer-joined', peer }, ws);
				return;
			}

			const roomCode = roomOf.get(ws);
			const room = roomCode ? rooms.get(roomCode) : undefined;
			const peer = room?.peers.get(ws);
			if (!room || !peer) return send(ws, { t: 'error', code: 'not-joined' });

			if (msg.t === 'control') {
				if (Math.abs(msg.at - now()) > MAX_SCHEDULE_SKEW_MS)
					return send(ws, { t: 'error', code: 'bad-message' });
				const playing =
					msg.action === 'play'
						? true
						: msg.action === 'pause'
							? false
							: (room.anchor?.playing ?? false);
				room.anchor = { playing, pos: msg.pos, at: msg.at, by: peer.id, reason: msg.reason };
				// Everyone, sender included, applies the same anchor at the same shared time.
				broadcast(room, { t: 'control', anchor: room.anchor });
				return;
			}
			if (msg.t === 'media') {
				const media: MediaInfo = {
					duration: msg.duration,
					ready: msg.ready,
					checking: msg.checking,
					fingerprint: msg.fingerprint,
					frames: msg.frames
				};
				room.media.set(peer.id, media);
				broadcast(room, { t: 'media', id: peer.id, media }, ws);
				return;
			}
			if (msg.t === 'chat') {
				if (!withinBurst(ws)) return;
				const line: ChatLine = {
					id: room.nextChatId++,
					from: peer.id,
					name: peer.name,
					text: msg.text,
					at: now()
				};
				room.chat = [...room.chat, line].slice(-CHAT_HISTORY);
				broadcast(room, { t: 'chat', line });
				return;
			}
			if (msg.t === 'react') {
				if (!withinBurst(ws)) return;
				broadcast(room, { t: 'react', from: peer.id, emoji: msg.emoji });
				return;
			}
			if (msg.t === 'signal') {
				// Video-call messages go to one person (each pair has its own connection).
				for (const [other, p] of room.peers) {
					if (other !== ws && (msg.to === null || p.id === msg.to)) {
						send(other, { t: 'signal', from: peer.id, data: msg.data });
					}
				}
			}
		});

		ws.on('close', () => {
			const roomCode = roomOf.get(ws);
			roomOf.delete(ws);
			const room = roomCode ? rooms.get(roomCode) : undefined;
			const peer = room?.peers.get(ws);
			if (!room || !peer || !roomCode) return;
			room.peers.delete(ws);
			room.media.delete(peer.id);
			broadcast(room, { t: 'peer-left', id: peer.id });
			// The last person left (often a dropped network): keep the room for a while, paused
			// where the film was, so coming back picks up at the same moment.
			if (room.peers.size === 0) {
				room.emptySince = now();
				room.media.clear();
				if (room.anchor) {
					room.anchor = {
						...room.anchor,
						playing: false,
						pos: positionAt(room.anchor, now()),
						at: now(),
						reason: 'user'
					};
				}
			}
		});
	});

	// Drop connections that stopped answering (a phone asleep, a network change).
	const heartbeat = setInterval(() => {
		for (const [code, room] of rooms) {
			if (room.emptySince !== null && now() - room.emptySince > EMPTY_ROOM_TTL_MS)
				rooms.delete(code);
		}
		for (const ws of wss.clients) {
			if (!alive.get(ws)) {
				ws.terminate();
				continue;
			}
			alive.set(ws, false);
			ws.ping();
		}
	}, 15_000);

	return new Promise((resolve) => {
		http.listen(port, () => {
			const address = http.address();
			resolve({
				port: typeof address === 'object' && address ? address.port : port,
				close: () =>
					new Promise<void>((done) => {
						clearInterval(heartbeat);
						for (const ws of wss.clients) ws.terminate();
						wss.close(() => http.close(() => done()));
					})
			});
		});
	});
}

// Started directly (not imported by a test): listen on PORT, default 8787.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const port = Number(process.env.PORT ?? 8787);
	void startRealtimeServer(port).then((s) =>
		console.log(`Gongchanjuan realtime listening on :${s.port}`)
	);
}
