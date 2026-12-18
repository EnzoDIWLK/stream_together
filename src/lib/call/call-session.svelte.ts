import type { RoomSession } from '#lib/sync/room-session.svelte.js';
import { isPolite, parseSignal, type CallSignal } from './signal';

export type CallStatus =
	'off' | 'starting' | 'waiting' | 'connecting' | 'connected' | 'failed' | 'denied';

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
}

export interface CallOptions {
	/**
	 * In a couple's private room, hanging up ends the call for both. In a guest room,
	 * someone leaving the call doesn't end it for the others.
	 */
	endForEveryone: () => boolean;
}

/**
 * The video call in a room, over WebRTC: one direct connection per pair of people
 * (a "mesh", fine for up to 4). Offers, answers and network candidates go through the
 * room's realtime connection, addressed to one person; audio and video go straight
 * between browsers, or through the TURN relay when a direct path is blocked.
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

	#room: RoomSession;
	#options: CallOptions;
	// Internal bookkeeping, not shown on the page: what the page shows is remoteStreams.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#links = new Map<string, Link>();

	constructor(room: RoomSession, options: CallOptions) {
		this.#room = room;
		this.#options = options;
		room.onSignal = (from, data) => void this.#handle(from, parseSignal(data));
	}

	/** Turns on camera and microphone and calls everyone in the room. */
	async start() {
		if (this.localStream) return;
		this.status = 'starting';
		this.problem = null;
		this.endedBy = null;
		try {
			if (!window.isSecureContext || !navigator.mediaDevices) throw new Error('insecure context');
			this.localStream = await navigator.mediaDevices.getUserMedia({
				audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
				video: {
					width: { ideal: 640 },
					height: { ideal: 360 },
					frameRate: { ideal: 24 },
					facingMode: 'user'
				}
			});
		} catch (error) {
			// Shows up in the browser console (F12) to help diagnose camera problems.
			console.warn('Camera or microphone could not start:', error);
			this.problem = mediaProblem(error, window.isSecureContext && !!navigator.mediaDevices);
			this.status = 'denied';
			return;
		}
		this.micOn = true;
		this.cameraOn = true;
		// Send our camera on connections that already carry someone else's, and open the rest.
		for (const link of this.#links.values()) this.#send(link);
		this.peersChanged(this.#room.peers.map((p) => p.id));
		this.#updateStatus();
	}

	/** Leaves the call (ends it for both in a private room) and turns the camera off. */
	stop() {
		if (this.localStream || this.#links.size)
			this.#room.sendSignal(null, { kind: 'hangup' } satisfies CallSignal);
		this.#endLocally();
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
		for (const id of [...this.#links.keys()]) if (!ids.includes(id)) this.#close(id);
		// Whoever has a camera on calls; people without one answer when called.
		if (this.localStream) for (const id of ids) this.#link(id);
		this.#updateStatus();
	}

	#endLocally() {
		for (const id of [...this.#links.keys()]) this.#close(id);
		this.localStream?.getTracks().forEach((t) => t.stop());
		this.localStream = null;
		this.status = 'off';
	}

	#link(id: string): Link {
		const existing = this.#links.get(id);
		if (existing) return existing;
		const pc = new RTCPeerConnection({ iceServers: this.#room.iceServers });
		const link: Link = { pc, makingOffer: false, ignoreOffer: false, sending: false };
		this.#links.set(id, link);

		pc.addEventListener('track', ({ streams }) => {
			const stream = streams[0];
			if (stream) this.remoteStreams = { ...this.remoteStreams, [id]: stream };
		});
		pc.addEventListener('icecandidate', ({ candidate }) => {
			if (candidate)
				this.#room.sendSignal(id, { kind: 'candidate', candidate: candidate.toJSON() });
		});
		pc.addEventListener('negotiationneeded', () => void this.#offer(id, link));
		pc.addEventListener('connectionstatechange', () => {
			if (pc.connectionState === 'failed') pc.restartIce();
			this.#updateStatus();
		});
		this.#send(link);
		return link;
	}

	/** Adds our camera and microphone to a connection (once). */
	#send(link: Link) {
		if (!this.localStream || link.sending) return;
		for (const track of this.localStream.getTracks()) link.pc.addTrack(track, this.localStream);
		link.sending = true;
	}

	#close(id: string) {
		this.#links.get(id)?.pc.close();
		this.#links.delete(id);
		this.remoteStreams = Object.fromEntries(
			Object.entries(this.remoteStreams).filter(([k]) => k !== id)
		);
	}

	/** Overall status shown on the page, for whoever has their camera on. */
	#updateStatus() {
		if (!this.localStream) return; // receiving only: the Start button stays
		const states = [...this.#links.values()].map((l) => l.pc.connectionState);
		if (!states.length) this.status = 'waiting';
		else if (states.includes('connected')) this.status = 'connected';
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
		this.#room.sendSignal(to, {
			kind: 'description',
			description: { type: description.type, sdp: description.sdp }
		} satisfies CallSignal);
	}

	/** "Perfect negotiation" per pair: both can offer; the polite one gives way on a collision. */
	async #handle(from: string, signal: CallSignal | null) {
		if (!signal) return;
		if (signal.kind === 'hangup') {
			this.#close(from);
			if (this.#options.endForEveryone()) {
				// Ending the call in a couple's room ends it on both sides: the camera turns off here too.
				this.#endLocally();
				this.endedBy = from;
			} else {
				this.#updateStatus();
			}
			return;
		}
		const me = this.#room.me?.id;
		if (!me || !this.#room.peers.some((p) => p.id === from)) return;
		const link = this.#link(from);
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
		} catch {
			this.#updateStatus();
		}
	}
}
