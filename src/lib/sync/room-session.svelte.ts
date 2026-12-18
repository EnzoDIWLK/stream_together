import type {
	Anchor,
	AnchorReason,
	ChatLine,
	ClientMessage,
	IceServer,
	MediaInfo,
	Peer,
	Reaction,
	ServerMessage
} from '../../../realtime/server';
import { estimateClock, leadTime, type ClockEstimate, type ClockSample } from './clock';
import { driftCorrection, expectedPosition, IN_SYNC_SECONDS, SEEK_SECONDS } from './playback';

export type RoomStatus =
	'idle' | 'connecting' | 'connected' | 'reconnecting' | 'full' | 'closed' | 'denied' | 'replaced';

/** Fetches a fresh room ticket from the site (null when the person may not enter). */
type TicketSource = () => Promise<string | null>;

/** How to enter: a private room shows a ticket from the site, a guest room just a name. */
export type RoomEntry = { ticket: TicketSource } | { name: string };

/** Close code the realtime service uses when the same person opens the room in another tab. */
const REPLACED = 4000;
export type SyncState = 'waiting' | 'in-sync' | 'catching-up';

const FIRST_PINGS = 8;
const PING_EVERY_MS = 10_000;
const DRIFT_CHECK_MS = 1_000;
/** A stall shorter than this is ignored: short hiccups right after a seek are normal. */
const STALL_GRACE_MS = 700;
/** The "Ready?" countdown before a film starts from a pause. */
const COUNTDOWN_MS = 3_000;
/** How often this side remembers where the film is, to resume after the server forgot the room. */
const SAVE_EVERY_MS = 1_000;

/**
 * One person's connection to a movie room. It keeps a shared clock with the realtime server,
 * sends play/pause/seek as actions scheduled on that clock, and keeps the local <video> on
 * the room's anchor, correcting drift as the film plays.
 */
export class RoomSession {
	status = $state<RoomStatus>('idle');
	me = $state<Peer | null>(null);
	/** Everyone else in the room, in the order they arrived. */
	peers = $state<Peer[]>([]);
	/** Each other person's film details, by their id. */
	peerMedia = $state<Record<string, MediaInfo>>({});
	anchor = $state<Anchor | null>(null);
	clock = $state<ClockEstimate | null>(null);
	sync = $state<SyncState>('waiting');
	/** The browser blocked playback until the person taps the page. */
	needsTap = $state(false);
	/** The room's chat, oldest first. */
	chat = $state<ChatLine[]>([]);
	/** Called for every reaction sent in the room (yours included), to float it over the film. */
	onReact: ((emoji: Reaction, from: string) => void) | null = null;
	#lastSave = 0;

	#ws: WebSocket | null = null;
	#url = '';
	#room = '';
	#entry: RoomEntry = { name: 'Guest' };
	#video: HTMLVideoElement | null = null;
	#samples: ClockSample[] = [];
	#pingId = 0;
	// Bookkeeping for clock pings, not UI state, so a plain Map is right here.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#pending = new Map<number, number>();
	#timers: ReturnType<typeof setTimeout>[] = [];
	#pingTimer: ReturnType<typeof setInterval> | undefined;
	#driftTimer: ReturnType<typeof setInterval> | undefined;
	#applyTimer: ReturnType<typeof setTimeout> | undefined;
	#retry = 0;
	#stallTimer: ReturnType<typeof setTimeout> | undefined;
	#pausedForStall = false;
	#closedByUser = false;

	/** Shared (server) clock time in ms. */
	sharedNow(): number {
		return Date.now() + (this.clock?.offset ?? 0);
	}

	connect(url: string, room: string, entry: RoomEntry) {
		this.#url = url;
		this.#room = room;
		this.#entry = entry;
		this.#closedByUser = false;
		this.#open();
	}

	disconnect() {
		this.#closedByUser = true;
		this.#stopTimers();
		this.#ws?.close();
		this.#ws = null;
		this.status = 'closed';
	}

	/** TURN/STUN servers for the video call, handed out by the realtime server on joining. */
	iceServers = $state<IceServer[]>([]);
	/** Called with each video-call message, and who sent it. */
	onSignal: ((from: string, data: unknown) => void) | null = null;

	/** Sends a video-call message (offer, answer, network candidate) to one person, or to everyone. */
	sendSignal(to: string | null, data: unknown) {
		this.#send({ t: 'signal', to, data });
	}

	/** Gives the session the page's <video>. Call again with null when it goes away. */
	attach(video: HTMLVideoElement | null) {
		this.#video?.removeEventListener('waiting', this.#onStall);
		this.#video?.removeEventListener('canplay', this.#onRecovered);
		this.#video = video;
		if (!video) return;
		video.addEventListener('waiting', this.#onStall);
		video.addEventListener('canplay', this.#onRecovered);
		this.#applyAnchor();
	}

	/** This side's video stalled while playing: after a short grace period, pause for both. */
	#onStall = () => {
		clearTimeout(this.#stallTimer);
		this.#stallTimer = setTimeout(() => {
			const video = this.#video;
			const anchor = this.anchor;
			if (!video || !anchor?.playing || this.sharedNow() < anchor.at) return;
			if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return;
			this.#pausedForStall = true;
			this.#control('pause', video.currentTime, 'buffering');
		}, STALL_GRACE_MS);
	};

	/** This side can play again: resume for both if the pause was ours and nobody changed it since. */
	#onRecovered = () => {
		clearTimeout(this.#stallTimer);
		const anchor = this.anchor;
		if (!this.#pausedForStall || !anchor) return;
		if (anchor.playing || anchor.reason !== 'buffering' || anchor.by !== this.me?.id) {
			this.#pausedForStall = false;
			return;
		}
		this.#pausedForStall = false;
		this.#control('play', anchor.pos);
	};

	/** This side's film details, as last reported to the partner. */
	myMedia = $state<MediaInfo | null>(null);

	/** Reports this side's film (length, readiness, fingerprints) to the partner. */
	setMedia(media: MediaInfo) {
		this.myMedia = media;
		this.#send({ t: 'media', ...media });
		if (media.ready) this.#applyAnchor();
	}

	/** Starts the film for everyone, after a short "Ready?" countdown when it was paused. */
	play() {
		if (this.anchor?.playing) return;
		const at = Math.max(this.#scheduledAt(), this.sharedNow() + COUNTDOWN_MS);
		this.#send({
			t: 'control',
			action: 'play',
			pos: this.#positionAt(at),
			at,
			reason: 'countdown'
		});
	}

	/** Sends a chat line to everyone in the room. */
	sendChat(text: string) {
		const clean = text.trim();
		if (clean) this.#send({ t: 'chat', text: clean });
	}

	/** Sends a reaction that floats over everyone's film. */
	react(emoji: Reaction) {
		this.#send({ t: 'react', emoji });
	}

	/**
	 * Where this person last was in this room's film (saved on this device), if the film has
	 * the same length. Used when the server no longer remembers the room.
	 */
	savedPosition(duration: number): number | null {
		try {
			const raw = localStorage.getItem(`lamplight:pos:${this.#room}`);
			const saved = raw ? (JSON.parse(raw) as { pos: number; duration: number }) : null;
			return saved && Math.abs(saved.duration - duration) < 2 ? saved.pos : null;
		} catch {
			return null;
		}
	}

	/**
	 * The server forgot the room (it restarted) while this side was playing: tell it where the
	 * film is, so everyone is back on one shared anchor.
	 */
	#restoreAnchor() {
		const video = this.#video;
		if (!video || video.paused || video.ended) return;
		const at = this.#scheduledAt();
		const pos = video.currentTime + (at - this.sharedNow()) / 1000;
		this.#send({ t: 'control', action: 'play', pos, at, reason: 'user' });
	}

	#savePosition(video: HTMLVideoElement) {
		if (Date.now() - this.#lastSave < SAVE_EVERY_MS || !Number.isFinite(video.duration)) return;
		this.#lastSave = Date.now();
		try {
			localStorage.setItem(
				`lamplight:pos:${this.#room}`,
				JSON.stringify({ pos: video.currentTime, duration: video.duration })
			);
		} catch {
			// Private browsing: nothing saved.
		}
	}

	pause() {
		this.#control('pause', this.#positionAt(this.#scheduledAt()));
	}

	toggle() {
		if (this.anchor?.playing) this.pause();
		else this.play();
	}

	seek(pos: number) {
		this.#control('seek', Math.max(0, pos));
	}

	/** Called from a tap after the browser refused to start the video by itself. */
	resume() {
		this.needsTap = false;
		this.#applyAnchor();
	}

	// ----- internals -----

	/** Connected: show a fresh ticket (they only live two minutes), then start the clock pings. */
	async #join(ws: WebSocket) {
		this.#retry = 0;
		if ('name' in this.#entry) {
			this.#send({ t: 'join', room: this.#room, ticket: null, name: this.#entry.name });
		} else {
			const ticket = await this.#entry.ticket().catch(() => null);
			if (ws !== this.#ws) return;
			if (!ticket) {
				this.status = 'denied';
				ws.close();
				return;
			}
			this.#send({ t: 'join', room: this.#room, ticket, name: null });
		}
		for (let i = 0; i < FIRST_PINGS; i++)
			this.#timers.push(setTimeout(() => this.#ping(), i * 120));
		this.#pingTimer = setInterval(() => this.#ping(), PING_EVERY_MS);
		this.#driftTimer = setInterval(() => this.#checkDrift(), DRIFT_CHECK_MS);
	}

	#open() {
		this.status = this.#retry > 0 ? 'reconnecting' : 'connecting';
		const ws = new WebSocket(this.#url);
		this.#ws = ws;
		ws.addEventListener('open', () => void this.#join(ws));
		ws.addEventListener('message', (e) => {
			try {
				this.#handle(JSON.parse(String(e.data)) as ServerMessage);
			} catch {
				// Ignore anything that isn't valid JSON from the server.
			}
		});
		ws.addEventListener('close', (event) => {
			this.#stopTimers();
			if (event.code === REPLACED) this.status = 'replaced';
			if (this.#closedByUser || ['full', 'denied', 'replaced'].includes(this.status)) return;
			this.peers = [];
			this.#retry++;
			this.status = 'reconnecting';
			this.#timers.push(setTimeout(() => this.#open(), Math.min(10_000, 1_000 * 2 ** this.#retry)));
		});
	}

	#handle(msg: ServerMessage) {
		switch (msg.t) {
			case 'welcome':
				this.status = 'connected';
				this.me = msg.you;
				this.iceServers = msg.iceServers;
				this.peers = msg.peers;
				this.peerMedia = Object.fromEntries(
					Object.entries(msg.media).filter(([id]) => id !== msg.you.id)
				);
				if (msg.anchor) this.#setAnchor(msg.anchor);
				else this.#restoreAnchor();
				this.chat = msg.chat;
				if (this.myMedia) this.#send({ t: 'media', ...this.myMedia });
				break;
			case 'pong': {
				const sent = this.#pending.get(msg.id);
				this.#pending.delete(msg.id);
				if (sent === undefined) break;
				this.#samples = [...this.#samples, { sent, server: msg.s, received: Date.now() }].slice(
					-12
				);
				this.clock = estimateClock(this.#samples);
				break;
			}
			case 'peer-joined':
				this.peers = [...this.peers.filter((p) => p.id !== msg.peer.id), msg.peer];
				break;
			case 'peer-left': {
				this.peers = this.peers.filter((p) => p.id !== msg.id);
				this.peerMedia = Object.fromEntries(
					Object.entries(this.peerMedia).filter(([id]) => id !== msg.id)
				);
				break;
			}
			case 'control':
				this.#setAnchor(msg.anchor);
				break;
			case 'media':
				if (msg.id !== this.me?.id) this.peerMedia = { ...this.peerMedia, [msg.id]: msg.media };
				break;
			case 'error':
				if (msg.code === 'room-full' || msg.code === 'not-allowed') {
					this.status = msg.code === 'room-full' ? 'full' : 'denied';
					this.#ws?.close();
				}
				break;
			case 'signal':
				this.onSignal?.(msg.from, msg.data);
				break;
			case 'chat':
				this.chat = [...this.chat, msg.line].slice(-50);
				break;
			case 'react':
				this.onReact?.(msg.emoji, msg.from);
				break;
		}
	}

	#send(msg: ClientMessage) {
		if (this.#ws?.readyState === WebSocket.OPEN) this.#ws.send(JSON.stringify(msg));
	}

	#ping() {
		const id = ++this.#pingId;
		this.#pending.set(id, Date.now());
		this.#send({ t: 'ping', id, c: Date.now() });
	}

	#scheduledAt(): number {
		return this.sharedNow() + leadTime(this.clock?.rtt ?? 300);
	}

	/** Where the film will be at shared time `at`, according to the room. */
	#positionAt(at: number): number {
		if (this.anchor) return expectedPosition(this.anchor, at, this.#video?.duration);
		return this.#video?.currentTime ?? 0;
	}

	#control(action: 'play' | 'pause' | 'seek', pos: number, reason: AnchorReason = 'user') {
		if (reason === 'user') this.#pausedForStall = false;
		this.#send({ t: 'control', action, pos, at: this.#scheduledAt(), reason });
	}

	#setAnchor(anchor: Anchor) {
		this.anchor = anchor;
		clearTimeout(this.#applyTimer);
		const wait = anchor.at - this.sharedNow();
		this.#applyTimer = setTimeout(() => this.#applyAnchor(), Math.max(0, wait));
	}

	#applyAnchor() {
		const video = this.#video;
		const anchor = this.anchor;
		if (!video || !anchor || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
		const target = expectedPosition(anchor, this.sharedNow(), video.duration);
		if (Math.abs(video.currentTime - target) > IN_SYNC_SECONDS) video.currentTime = target;
		video.playbackRate = 1;
		if (anchor.playing) {
			video.play().catch(() => {
				this.needsTap = true;
			});
		} else {
			video.pause();
		}
		this.sync = 'in-sync';
	}

	#checkDrift() {
		if (
			this.#pausedForStall &&
			(this.#video?.readyState ?? 0) >= HTMLMediaElement.HAVE_FUTURE_DATA
		) {
			this.#onRecovered();
		}
		const video = this.#video;
		const anchor = this.anchor;
		if (!video || !anchor) {
			this.sync = 'waiting';
			return;
		}
		if (!anchor.playing || this.sharedNow() < anchor.at || video.paused || video.seeking) return;
		this.#savePosition(video);
		const expected = expectedPosition(anchor, this.sharedNow(), video.duration);
		const correction = driftCorrection(video.currentTime, expected);
		if (correction.kind === 'seek') {
			video.currentTime = correction.to;
			video.playbackRate = 1;
			this.sync = 'catching-up';
		} else if (correction.kind === 'rate') {
			video.playbackRate = correction.rate;
			this.sync =
				Math.abs(video.currentTime - expected) > SEEK_SECONDS / 2 ? 'catching-up' : 'in-sync';
		} else {
			video.playbackRate = 1;
			this.sync = 'in-sync';
		}
	}

	#stopTimers() {
		this.#timers.splice(0).forEach(clearTimeout);
		clearInterval(this.#pingTimer);
		clearInterval(this.#driftTimer);
		clearTimeout(this.#applyTimer);
		clearTimeout(this.#stallTimer);
	}
}

/** WebSocket address of the realtime service: VITE_REALTIME_URL, else :8787 in dev, else /rt. */
export function realtimeUrl(location: Location): string {
	const configured = import.meta.env.VITE_REALTIME_URL as string | undefined;
	if (configured) return configured;
	const ws = location.protocol === 'https:' ? 'wss:' : 'ws:';
	return import.meta.env.DEV ? `${ws}//${location.hostname}:8787` : `${ws}//${location.host}/rt`;
}
