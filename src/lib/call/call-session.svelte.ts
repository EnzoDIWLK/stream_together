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

/**
 * The video call between the two people in a room, over WebRTC.
 * Offers, answers and network candidates go through the room's realtime connection;
 * audio and video go straight between the two browsers, or through the TURN relay
 * when a direct path is blocked (common between China and Europe).
 */
export class CallSession {
	status = $state<CallStatus>('off');
	localStream = $state<MediaStream | null>(null);
	remoteStream = $state<MediaStream | null>(null);
	micOn = $state(true);
	cameraOn = $state(true);
	problem = $state<MediaProblem | null>(null);
	/** True after the partner hung up, until either side starts a call again. */
	endedByPartner = $state(false);

	#room: RoomSession;
	#pc: RTCPeerConnection | null = null;
	#partnerId: string | null = null;
	#makingOffer = false;
	#ignoreOffer = false;

	constructor(room: RoomSession) {
		this.#room = room;
		room.onSignal = (data) => void this.#handle(parseSignal(data));
	}

	/** Turns on camera and microphone and calls the partner (or waits for them). */
	async start() {
		if (this.localStream) return;
		this.status = 'starting';
		this.problem = null;
		this.endedByPartner = false;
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
		const pc = this.#pc;
		if (pc) {
			// Already receiving the partner's picture: send ours on the same connection.
			for (const track of this.localStream.getTracks()) pc.addTrack(track, this.localStream);
			this.status = pc.connectionState === 'connected' ? 'connected' : 'connecting';
		} else {
			this.partnerChanged(this.#room.partner?.id ?? null);
		}
	}

	/** Hangs up for both people and turns the camera off. */
	stop() {
		if (this.localStream || this.remoteStream || this.#pc) {
			this.#room.sendSignal({ kind: 'hangup' } satisfies CallSignal);
		}
		this.#endLocally();
	}

	#endLocally() {
		this.#closePeer();
		this.localStream?.getTracks().forEach((t) => t.stop());
		this.localStream = null;
		this.status = 'off';
	}

	toggleMic() {
		this.micOn = !this.micOn;
		this.localStream?.getAudioTracks().forEach((t) => (t.enabled = this.micOn));
	}

	toggleCamera() {
		this.cameraOn = !this.cameraOn;
		this.localStream?.getVideoTracks().forEach((t) => (t.enabled = this.cameraOn));
	}

	/** Call when the partner joins, leaves or reconnects (their id changes). */
	partnerChanged(partnerId: string | null) {
		if (partnerId === this.#partnerId && this.#pc) return;
		this.#closePeer();
		this.#partnerId = partnerId;
		if (!partnerId) {
			if (this.localStream) this.status = 'waiting';
			return;
		}
		// Calling is started by whoever has a camera on; the other side answers.
		if (this.localStream) this.#ensurePeer();
	}

	#ensurePeer(): RTCPeerConnection {
		if (this.#pc) return this.#pc;
		const pc = new RTCPeerConnection({ iceServers: this.#room.iceServers });
		this.#pc = pc;
		this.status = this.localStream ? 'connecting' : this.status;

		pc.addEventListener('track', ({ streams }) => {
			this.remoteStream = streams[0] ?? null;
		});
		pc.addEventListener('icecandidate', ({ candidate }) => {
			if (candidate) this.#room.sendSignal({ kind: 'candidate', candidate: candidate.toJSON() });
		});
		pc.addEventListener('negotiationneeded', () => void this.#offer(pc));
		pc.addEventListener('connectionstatechange', () => {
			if (pc !== this.#pc) return;
			// Someone only receiving (camera still off) stays 'off', with the Start button.
			if (!this.localStream) return;
			if (pc.connectionState === 'connected') this.status = 'connected';
			else if (pc.connectionState === 'failed') {
				this.status = 'failed';
				pc.restartIce();
			} else if (pc.connectionState === 'disconnected') this.status = 'connecting';
		});

		for (const track of this.localStream?.getTracks() ?? [])
			pc.addTrack(track, this.localStream as MediaStream);
		return pc;
	}

	async #offer(pc: RTCPeerConnection) {
		try {
			this.#makingOffer = true;
			await pc.setLocalDescription();
			if (pc.localDescription) this.#send(pc.localDescription);
		} catch {
			this.status = 'failed';
		} finally {
			this.#makingOffer = false;
		}
	}

	#send(description: RTCSessionDescription) {
		if (description.type !== 'offer' && description.type !== 'answer') return;
		this.#room.sendSignal({
			kind: 'description',
			description: { type: description.type, sdp: description.sdp }
		} satisfies CallSignal);
	}

	/** "Perfect negotiation": both sides can offer; the polite one gives way on a collision. */
	async #handle(signal: CallSignal | null) {
		if (!signal) return;
		if (signal.kind === 'hangup') {
			// Ending the call ends it on both sides: the camera turns off here too.
			this.#endLocally();
			this.endedByPartner = true;
			return;
		}
		const me = this.#room.me?.id;
		const partner = this.#room.partner?.id;
		if (!me || !partner) return;
		const pc = this.#ensurePeer();
		try {
			if (signal.kind === 'description') {
				const collision =
					signal.description.type === 'offer' &&
					(this.#makingOffer || pc.signalingState !== 'stable');
				this.#ignoreOffer = !isPolite(me, partner) && collision;
				if (this.#ignoreOffer) return;
				await pc.setRemoteDescription(signal.description);
				if (signal.description.type === 'offer') {
					await pc.setLocalDescription();
					if (pc.localDescription) this.#send(pc.localDescription);
				}
			} else {
				try {
					await pc.addIceCandidate(signal.candidate);
				} catch (error) {
					if (!this.#ignoreOffer) throw error;
				}
			}
		} catch {
			this.status = 'failed';
		}
	}

	#closePeer() {
		this.#pc?.close();
		this.#pc = null;
		this.remoteStream = null;
		this.#makingOffer = false;
		this.#ignoreOffer = false;
	}
}
