/** Video-call messages exchanged through the realtime server. */
export type CallSignal =
	| { kind: 'description'; description: { type: 'offer' | 'answer'; sdp: string } }
	| {
			kind: 'candidate';
			candidate: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };
	  }
	| { kind: 'hangup' };

/** Checks a message from the partner before handing it to WebRTC. */
export function parseSignal(data: unknown): CallSignal | null {
	if (typeof data !== 'object' || data === null) return null;
	const o = data as Record<string, unknown>;
	if (o.kind === 'hangup') return { kind: 'hangup' };
	if (o.kind === 'description' && typeof o.description === 'object' && o.description !== null) {
		const d = o.description as Record<string, unknown>;
		if (
			(d.type === 'offer' || d.type === 'answer') &&
			typeof d.sdp === 'string' &&
			d.sdp.length < 100_000
		) {
			return { kind: 'description', description: { type: d.type, sdp: d.sdp } };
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
				}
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
