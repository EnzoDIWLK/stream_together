import type { RoomSession } from '#lib/sync/room-session.svelte.js';
import { nextAction, type LinkHealth } from './health';
import { isPolite, parseSignal, type CallSignal } from './signal';

export type CallStatus =
	| 'off'
	| 'starting'
	| 'waiting'
	| 'connecting'
	| 'connected'
	| 'reconnecting'
	| 'failed'
	| 'denied';

/** Why the camera or microphone couldn't start, so the page can say what to do. */
export type MediaProblem = 'blocked' | 'not-found' | 'in-use' | 'insecure' | 'other';

/** Maps a getUserMedia failure to something a person can act on. */
export function mediaProblem(error: unknown, secureContext: boolean): MediaProblem {
	if (!secureContext) return 'insecure';
	const name = error instanceof Error || error instanceof DOMException ? error.name : '';
	if (name === 'NotAllowedError' || name === 'SecurityError') return 'blocked';
	if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'not-found';
	if (name === 'NotReadableError' || name === 'AbortError') return 'in-use';
	return 'other';
}

/** One WebRTC connection to one other person, with its "perfect negotiation" state. */
interface Link {
	pc: RTCPeerConnection;
	makingOffer: boolean;
	ignoreOffer: boolean;
	/** Tracks already added to this connection, so a camera is never added twice. */
	sending: boolean;
	/** The other person's page id, from their messages: a new one means they reloaded. */
	remote: string | null;
	/** Ever connected: a drop after that shows "reconnecting" rather than "connecting". */
	wasConnected: boolean;
	health: LinkHealth;
}

export interface CallOptions {
	/**
	 * In a couple's private room, hanging up ends the call for both. In a guest room,
	 * someone leaving the call doesn't end it for the others.
	 */
	endForEveryone: () => boolean;
	/** Remembers that the camera is on, so the call comes back after a reload (per tab). */
	rememberKey?: string;
}

const MEDIA: MediaStreamConstraints = {
	audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
	video: {
		width: { ideal: 640 },
		height: { ideal: 360 },
		frameRate: { ideal: 24 },
		facingMode: 'user'
	}
};
const CHECK_EVERY_MS = 2_000;

/**
 * The video call in a room, over WebRTC: one direct connection per pair of people
 * (a "mesh", fine for up to 4). Offers, answers and network candidates go through the
 * room's realtime connection, addressed to one person; audio and video go straight
 * between browsers, or through the TURN relay when a direct path is blocked.
 *
 * It keeps itself alive: a short drop of the site connection doesn't end the call, a network
 * change restarts the path, a stuck connection is rebuilt on both sides, a camera that stops
 * is restarted, and after a reload the call comes back by itself.
 */
export class CallSession {
	status = $state<CallStatus>('off');
	localStream = $state<MediaStream | null>(null);
	/** Each other person's camera, by their id. */
	remoteStreams = $state<Record<string, MediaStream>>({});
	micOn = $state(true);
	cameraOn = $state(true);
	problem = $state<MediaProblem | null>(null);
	/** Id of the person who ended the call for everyone (private rooms), until a new call starts. */
	endedBy = $state<string | null>(null);
	/**
	 * "Just us": the film is paused and unloaded on every side, so the whole connection goes to
	 * the call, which then sends a sharper picture and richer sound.
	 */
	focus = $state(false);

	#room: RoomSession;
	#options: CallOptions;
	/** This page's id, sent with every message. */
	#instance = Math.random().toString(36).slice(2, 12);
	// Internal bookkeeping, not shown on the page: what the page shows is remoteStreams.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#links = new Map<string, Link>();
	#present: string[] = [];
	#checker: ReturnType<typeof setInterval> | null = null;
	#restartingMedia = false;

	constructor(room: RoomSession, options: CallOptions) {
		this.#room = room;
		this.#options = options;
		room.onSignal = (from, data) => void this.#handle(from, parseSignal(data));
	}

	/** True when this tab had the camera on before a reload, so the page can turn it back on. */
	get wantsResume(): boolean {
		try {
			return (
				!!this.#options.rememberKey && sessionStorage.getItem(this.#options.rememberKey) === 'on'
			);
		} catch {
			return false;
		}
	}

	#remember(on: boolean) {
		const key = this.#options.rememberKey;
		if (!key) return;
		try {
			if (on) sessionStorage.setItem(key, 'on');
			else sessionStorage.removeItem(key);
		} catch {
			// Not remembered: after a reload, Start video call is pressed again.
		}
	}

	/** Turns on camera and microphone and calls everyone in the room. */
	async start() {
		if (this.localStream) return;
		this.status = 'starting';
		this.problem = null;
		this.endedBy = null;
		let stream: MediaStream;
		try {
			stream = await this.#getMedia();
		} catch (error) {
			// Shows up in the browser console (F12) to help diagnose camera problems.
			console.warn('Camera or microphone could not start:', error);
			this.problem = mediaProblem(error, window.isSecureContext && !!navigator.mediaDevices);
			this.status = 'denied';
			this.#remember(false);
			return;
		}
		this.localStream = stream;
		this.micOn = true;
		this.cameraOn = true;
		this.#watchTracks(stream);
		this.#remember(true);
		if (this.focus) void this.#applyQuality();
		// Send our camera on connections that already carry someone else's, and open the rest.
		for (const link of this.#links.values()) this.#send(link);
		this.peersChanged(this.#present);
		this.#startChecks();
		this.#updateStatus();
	}

	/** End call: in a private room it ends for both; in a guest room only you leave. */
	stop() {
		if (this.localStream || this.#links.size) this.#signal(null, { kind: 'hangup' });
		this.#remember(false);
		this.#endLocally();
	}

	/**
	 * Leaving the page (closing or reloading it): the others keep their call, waiting for you,
	 * and it comes back by itself if you return in this tab.
	 */
	leave() {
		if (this.localStream || this.#links.size) this.#signal(null, { kind: 'leave' });
		this.#endLocally();
	}

	/** Turns "Just us" on or off, for everyone in the room. */
	setFocus(on: boolean) {
		if (this.focus === on) return;
		this.focus = on;
		this.#signal(null, { kind: 'focus', on });
		void this.#applyQuality();
	}

	/**
	 * Picture and sound quality: normal while the film shares the connection, higher in
	 * "Just us" (720p at 30 fps up to 2.5 Mbit/s, and fuller sound).
	 */
	async #applyQuality() {
		const high = this.focus;
		const video = this.localStream?.getVideoTracks()[0];
		await video
			?.applyConstraints(
				high
					? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
					: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } }
			)
			.catch(() => undefined);
		for (const link of this.#links.values()) {
			for (const sender of link.pc.getSenders()) {
				const kind = sender.track?.kind;
				if (!kind) continue;
				const params = sender.getParameters();
				if (!params.encodings?.length) continue; // not negotiated yet: done once connected
				for (const encoding of params.encodings) {
					encoding.maxBitrate = high ? (kind === 'video' ? 2_500_000 : 96_000) : undefined;
				}
				await sender.setParameters(params).catch(() => undefined);
			}
		}
	}

	toggleMic() {
		this.micOn = !this.micOn;
		this.localStream?.getAudioTracks().forEach((t) => (t.enabled = this.micOn));
	}

	toggleCamera() {
		this.cameraOn = !this.cameraOn;
		this.localStream?.getVideoTracks().forEach((t) => (t.enabled = this.cameraOn));
	}

	/** Call with the ids of everyone else in the room whenever someone arrives or leaves. */
	peersChanged(ids: string[]) {
		this.#present = ids;
		const now = Date.now();
		for (const [id, link] of this.#links) {
			const here = ids.includes(id);
			// Someone who drops off the site connection may only be reconnecting: their call
			// keeps going, and the checks close it later only if it dies.
			if (!here && link.health.missingSince === null) link.health.missingSince = now;
			if (here) link.health.missingSince = null;
		}
		// Whoever has a camera on calls; people without one answer when called.
		if (this.localStream) for (const id of ids) this.#link(id);
		if (this.#links.size) this.#startChecks();
		this.#updateStatus();
	}

	/** Runs the health checks now, e.g. when the tab becomes visible again. */
	checkNow() {
		this.#check();
	}

	#endLocally() {
		for (const id of [...this.#links.keys()]) this.#close(id);
		this.localStream?.getTracks().forEach((t) => {
			t.onended = null;
			t.stop();
		});
		this.localStream = null;
		this.status = 'off';
		this.#stopChecks();
	}

	#signal(to: string | null, body: CallSignal) {
		this.#room.sendSignal(to, { ...body, from: this.#instance } satisfies CallSignal);
	}

	async #getMedia(): Promise<MediaStream> {
		if (!window.isSecureContext || !navigator.mediaDevices) throw new Error('insecure context');
		return navigator.mediaDevices.getUserMedia(MEDIA);
	}

	/**
	 * A camera or microphone can stop on its own: unplugged, taken by another app, or paused
	 * by the phone. Get them again and swap them into every connection, without renegotiating.
	 */
	#watchTracks(stream: MediaStream) {
		for (const track of stream.getTracks()) track.onended = () => void this.#restartMedia();
	}

	async #restartMedia() {
		if (!this.localStream || this.#restartingMedia) return;
		this.#restartingMedia = true;
		try {
			for (let attempt = 0; attempt < 5 && this.localStream; attempt++) {
				await new Promise((r) => setTimeout(r, 1_000 * (attempt + 1)));
				if (!this.localStream) return;
				try {
					const fresh = await this.#getMedia();
					const old = this.localStream;
					for (const track of fresh.getTracks()) {
						track.enabled = track.kind === 'audio' ? this.micOn : this.cameraOn;
						for (const link of this.#links.values()) {
							// An ended track stays on its sender, so the kind still matches.
							const sender = link.pc.getSenders().find((s) => s.track?.kind === track.kind);
							await sender?.replaceTrack(track).catch(() => undefined);
						}
					}
					old.getTracks().forEach((t) => {
						t.onended = null;
						t.stop();
					});
					this.localStream = fresh;
					this.#watchTracks(fresh);
					return;
				} catch (error) {
					console.warn('Camera could not restart yet:', error);
				}
			}
			this.problem = 'in-use';
		} finally {
			this.#restartingMedia = false;
		}
	}

	#newHealth(now = Date.now()): LinkHealth {
		return {
			state: 'new',
			stable: true,
			since: now,
			lastIceRestart: 0,
			lastRebuild: 0,
			rebuilds: 0,
			missingSince: null
		};
	}

	#link(id: string): Link {
		const existing = this.#links.get(id);
		if (existing) return existing;
		const pc = new RTCPeerConnection({ iceServers: this.#room.iceServers });
		const link: Link = {
			pc,
			makingOffer: false,
			ignoreOffer: false,
			sending: false,
			remote: null,
			wasConnected: false,
			health: this.#newHealth()
		};
		if (!this.#present.includes(id)) link.health.missingSince = Date.now();
		this.#links.set(id, link);

		pc.addEventListener('track', ({ streams, track }) => {
			const stream = streams[0] ?? new MediaStream([track]);
			this.remoteStreams = { ...this.remoteStreams, [id]: stream };
		});
		pc.addEventListener('icecandidate', ({ candidate }) => {
			if (!candidate) return;
			this.#signal(id, {
				kind: 'candidate',
				candidate: {
					candidate: candidate.candidate,
					sdpMid: candidate.sdpMid,
					sdpMLineIndex: candidate.sdpMLineIndex
				}
			});
		});
		pc.addEventListener('negotiationneeded', () => void this.#offer(id, link));
		pc.addEventListener('signalingstatechange', () => {
			link.health.stable = pc.signalingState === 'stable';
		});
		pc.addEventListener('connectionstatechange', () => {
			if (this.#links.get(id) !== link) return;
			const state = pc.connectionState;
			link.health.state = state;
			link.health.since = Date.now();
			if (state === 'connected') {
				link.wasConnected = true;
				link.health.rebuilds = 0;
				if (this.focus) void this.#applyQuality();
			}
			if (state === 'failed') this.#check();
			this.#updateStatus();
		});
		this.#send(link);
		// Someone arriving learns that the room is in "Just us".
		if (this.focus && this.#present.includes(id)) this.#signal(id, { kind: 'focus', on: true });
		return link;
	}

	/** Adds our camera and microphone to a connection (once). */
	#send(link: Link) {
		if (!this.localStream || link.sending) return;
		for (const track of this.localStream.getTracks()) link.pc.addTrack(track, this.localStream);
		link.sending = true;
	}

	#close(id: string) {
		const link = this.#links.get(id);
		if (link) {
			link.pc.onicecandidate = null;
			link.pc.close();
		}
		this.#links.delete(id);
		this.remoteStreams = Object.fromEntries(
			Object.entries(this.remoteStreams).filter(([k]) => k !== id)
		);
	}

	/** Starts a fresh connection to someone, keeping what we knew about their page. */
	#rebuild(id: string, tell: boolean) {
		const old = this.#links.get(id);
		if (tell) this.#signal(id, { kind: 'reset' });
		const remote = old?.remote ?? null;
		const rebuilds = (old?.health.rebuilds ?? 0) + 1;
		const missingSince = old?.health.missingSince ?? null;
		const wasConnected = old?.wasConnected ?? false;
		// Keep showing their last picture until the new connection brings it back.
		const stream = this.remoteStreams[id];
		this.#close(id);
		if (stream) this.remoteStreams = { ...this.remoteStreams, [id]: stream };
		const link = this.#link(id);
		link.remote = remote;
		link.wasConnected = wasConnected;
		link.health.rebuilds = rebuilds;
		link.health.lastRebuild = Date.now();
		link.health.missingSince = missingSince;
		return link;
	}

	#startChecks() {
		this.#checker ??= setInterval(() => this.#check(), CHECK_EVERY_MS);
	}

	#stopChecks() {
		if (this.#checker) clearInterval(this.#checker);
		this.#checker = null;
	}

	#check() {
		const now = Date.now();
		for (const [id, link] of [...this.#links]) {
			const action = nextAction(link.health, now);
			if (action === 'restart-ice') {
				link.health.lastIceRestart = now;
				link.pc.restartIce();
			} else if (action === 'rebuild') {
				this.#rebuild(id, true);
			} else if (action === 'close') {
				this.#close(id);
			}
		}
		if (!this.#links.size && !this.localStream) this.#stopChecks();
		this.#updateStatus();
	}

	/** Overall status shown on the page, for whoever has their camera on. */
	#updateStatus() {
		if (!this.localStream) return; // receiving only: the Start button stays
		const links = [...this.#links.values()];
		const states = links.map((l) => l.pc.connectionState);
		if (!links.length) this.status = 'waiting';
		else if (states.includes('connected')) this.status = 'connected';
		else if (links.some((l) => l.wasConnected)) this.status = 'reconnecting';
		else if (states.every((s) => s === 'failed')) this.status = 'failed';
		else this.status = 'connecting';
	}

	async #offer(id: string, link: Link) {
		try {
			link.makingOffer = true;
			await link.pc.setLocalDescription();
			if (link.pc.localDescription) this.#description(id, link.pc.localDescription);
		} catch {
			this.#updateStatus();
		} finally {
			link.makingOffer = false;
		}
	}

	#description(to: string, description: RTCSessionDescription) {
		if (description.type !== 'offer' && description.type !== 'answer') return;
		this.#signal(to, {
			kind: 'description',
			description: { type: description.type, sdp: description.sdp }
		});
	}

	/** "Perfect negotiation" per pair: both can offer; the polite one gives way on a collision. */
	async #handle(from: string, signal: CallSignal | null) {
		if (!signal) return;
		if (signal.kind === 'hangup') {
			this.#close(from);
			if (this.#options.endForEveryone()) {
				// Ending the call in a couple's room ends it on both sides: the camera turns off here too.
				this.#remember(false);
				this.#endLocally();
				this.endedBy = from;
			} else {
				this.#updateStatus();
			}
			return;
		}
		if (signal.kind === 'leave') {
			this.#close(from);
			this.#updateStatus();
			return;
		}
		if (signal.kind === 'focus') {
			if (this.focus !== signal.on) {
				this.focus = signal.on;
				void this.#applyQuality();
			}
			return;
		}
		const me = this.#room.me?.id;
		if (!me || !this.#room.peers.some((p) => p.id === from)) return;

		let link = this.#links.get(from);
		// A message from a new page of theirs (they reloaded): the old connection is useless.
		if (link && signal.from && link.remote && link.remote !== signal.from) {
			link = this.#rebuild(from, false);
		}
		if (signal.kind === 'reset') {
			// They're rebuilding; do the same (without asking them back).
			link = this.#rebuild(from, false);
			link.remote = signal.from ?? link.remote;
			return;
		}
		link ??= this.#link(from);
		if (signal.from) link.remote = signal.from;
		try {
			if (signal.kind === 'description') {
				const collision =
					signal.description.type === 'offer' &&
					(link.makingOffer || link.pc.signalingState !== 'stable');
				link.ignoreOffer = !isPolite(me, from) && collision;
				if (link.ignoreOffer) return;
				await link.pc.setRemoteDescription(signal.description);
				if (signal.description.type === 'offer') {
					await link.pc.setLocalDescription();
					if (link.pc.localDescription) this.#description(from, link.pc.localDescription);
				}
			} else {
				try {
					await link.pc.addIceCandidate(signal.candidate);
				} catch (error) {
					if (!link.ignoreOffer) throw error;
				}
			}
		} catch (error) {
			console.warn('Call negotiation problem; the connection will be rebuilt:', error);
			// An offer that can't be applied means our states no longer match: start over.
			const current = this.#links.get(from);
			const recently = current && Date.now() - current.health.lastRebuild < 5_000;
			if (signal.kind === 'description' && signal.description.type === 'offer' && !recently) {
				this.#rebuild(from, true);
			}
			this.#updateStatus();
		}
	}
}
