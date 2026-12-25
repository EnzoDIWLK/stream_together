/**
 * Video-call messages exchanged through the realtime server.
 *
 * Every message carries `from`, a random id for the sender's page: when someone reloads the
 * page, their new page has a new id, and the other side knows to start a fresh connection
 * instead of patching the old one (which can no longer work).
 */
type Body =
	| { kind: 'description'; description: { type: 'offer' | 'answer'; sdp: string } }
	| {
			kind: 'candidate';
			candidate: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };
	  }
	/** Ends the call for everyone (End call in a private room). */
	| { kind: 'hangup' }
	/** Leaves without ending it for the others: closing or reloading the page. */
	| { kind: 'leave' }
	/** "Our connection is stuck: let's both start a new one." */
	| { kind: 'reset' }
	/** "Just us" mode on or off for everyone: the film pauses and the call gets the connection. */
	| { kind: 'focus'; on: boolean };

export type CallSignal = Body & { from?: string };

const instanceOf = (o: Record<string, unknown>) =>
	typeof o.from === 'string' && o.from.length <= 64 ? { from: o.from } : {};

/** Checks a message from another person before handing it to WebRTC. */
export function parseSignal(data: unknown): CallSignal | null {
	if (typeof data !== 'object' || data === null) return null;
	const o = data as Record<string, unknown>;
	if (o.kind === 'hangup' || o.kind === 'leave' || o.kind === 'reset')
		return { kind: o.kind, ...instanceOf(o) };
	if (o.kind === 'focus' && typeof o.on === 'boolean')
		return { kind: 'focus', on: o.on, ...instanceOf(o) };
	if (o.kind === 'description' && typeof o.description === 'object' && o.description !== null) {
		const d = o.description as Record<string, unknown>;
		if (
			(d.type === 'offer' || d.type === 'answer') &&
			typeof d.sdp === 'string' &&
			d.sdp.length < 100_000
		) {
			return {
				kind: 'description',
				description: { type: d.type, sdp: d.sdp },
				...instanceOf(o)
			};
		}
	}
	if (o.kind === 'candidate' && typeof o.candidate === 'object' && o.candidate !== null) {
		const c = o.candidate as Record<string, unknown>;
		if (typeof c.candidate === 'string' && c.candidate.length < 2_000) {
			return {
				kind: 'candidate',
				candidate: {
					candidate: c.candidate,
					sdpMid: typeof c.sdpMid === 'string' ? c.sdpMid : null,
					sdpMLineIndex: typeof c.sdpMLineIndex === 'number' ? c.sdpMLineIndex : null
				},
				...instanceOf(o)
			};
		}
	}
	return null;
}

/**
 * In "perfect negotiation" one side gives way when both send an offer at once.
 * Both sides must agree on who: the one with the greater id is polite.
 */
export function isPolite(myId: string, partnerId: string): boolean {
	return myId > partnerId;
}
