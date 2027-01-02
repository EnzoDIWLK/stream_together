/**
 * Lowers the film while someone on the call talks, the way radio presenters talk over music,
 * then brings it back. Each other person's sound is measured with the Web Audio API (nothing is
 * recorded or sent); this browser's film volume follows.
 */

/** How loud the film gets while someone talks, as a share of the chosen film volume. */
export const DUCKED = 0.4;
/** Louder than this (dB of full scale) counts as speech; room noise sits well below. */
const SPEECH_DB = -45;
/** Speech must last this long to lower the film, so a cough or a click doesn't. */
const ATTACK_MS = 150;
/** The film waits this long after the last word before coming back, so pauses don't pump it. */
const RELEASE_MS = 900;
/** Fading down is quick, coming back is gentle. */
const DOWN_PER_SECOND = 1 / 0.3;
const UP_PER_SECOND = 1 / 1.2;

export interface VoiceState {
	speaking: boolean;
	/** When the level went above / below the speech threshold (null while it isn't). */
	loudSince: number | null;
	quietSince: number | null;
}

export const silent = (): VoiceState => ({ speaking: false, loudSince: null, quietSince: null });

/** One measurement of a voice: is that person speaking now? */
export function hearVoice(state: VoiceState, db: number, now: number): VoiceState {
	if (db >= SPEECH_DB) {
		const loudSince = state.loudSince ?? now;
		return {
			speaking: state.speaking || now - loudSince >= ATTACK_MS,
			loudSince,
			quietSince: null
		};
	}
	const quietSince = state.quietSince ?? now;
	return {
		speaking: state.speaking && now - quietSince < RELEASE_MS,
		loudSince: null,
		quietSince
	};
}

/** Moves the film's level a step towards where it should be (1 = normal, DUCKED = lowered). */
export function stepLevel(current: number, speaking: boolean, elapsedMs: number): number {
	const target = speaking ? DUCKED : 1;
	const step = ((speaking ? DOWN_PER_SECOND : UP_PER_SECOND) * elapsedMs) / 1000;
	return current > target ? Math.max(target, current - step) : Math.min(target, current + step);
}

/** Root-mean-square level of a block of samples, in dB of full scale. */
export function levelDb(samples: Float32Array): number {
	let sum = 0;
	for (const s of samples) sum += s * s;
	const rms = Math.sqrt(sum / Math.max(1, samples.length));
	return rms > 0 ? 20 * Math.log10(rms) : -Infinity;
}

interface Listener {
	source: MediaStreamAudioSourceNode;
	analyser: AnalyserNode;
	state: VoiceState;
}

const TICK_MS = 50;

export class FilmDucker {
	/** Multiplies the film volume: 1 normally, down to DUCKED while someone talks. */
	factor = $state(1);
	/** Someone on the call is talking now. */
	speaking = $state(false);

	#context: AudioContext | null = null;
	// Internal bookkeeping, not shown on the page.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#listeners = new Map<MediaStream, Listener>();
	#timer: ReturnType<typeof setInterval> | null = null;
	#enabled = false;
	#last = 0;
	#buffer = new Float32Array(1024);

	/** Listens to these voices (the call's other people). Call again whenever they change. */
	watch(streams: MediaStream[], enabled: boolean) {
		this.#enabled = enabled;
		const wanted = enabled ? streams.filter((s) => s.getAudioTracks().length) : [];
		for (const [stream, listener] of this.#listeners) {
			if (!wanted.includes(stream)) {
				listener.source.disconnect();
				this.#listeners.delete(stream);
			}
		}
		if (wanted.length) {
			const context = this.#audio();
			if (context) {
				for (const stream of wanted) {
					if (this.#listeners.has(stream)) continue;
					try {
						const source = context.createMediaStreamSource(stream);
						const analyser = context.createAnalyser();
						analyser.fftSize = 1024;
						// Only measured, never played: the call's own <video> plays the sound.
						source.connect(analyser);
						this.#listeners.set(stream, { source, analyser, state: silent() });
					} catch {
						// A stream without audio yet; tried again on the next change.
					}
				}
			}
		}
		if (this.#listeners.size || this.factor < 1) this.#start();
	}

	/** Browsers start audio only after a click or key: call this from one. */
	resume() {
		void this.#context?.resume().catch(() => undefined);
	}

	stop() {
		for (const listener of this.#listeners.values()) listener.source.disconnect();
		this.#listeners.clear();
		if (this.#timer) clearInterval(this.#timer);
		this.#timer = null;
		void this.#context?.close().catch(() => undefined);
		this.#context = null;
		this.factor = 1;
		this.speaking = false;
	}

	#audio(): AudioContext | null {
		if (this.#context) return this.#context;
		if (typeof AudioContext === 'undefined') return null;
		this.#context = new AudioContext();
		return this.#context;
	}

	#start() {
		if (this.#timer) return;
		this.#last = performance.now();
		this.#timer = setInterval(() => this.#tick(), TICK_MS);
	}

	#tick() {
		const now = performance.now();
		const elapsed = now - this.#last;
		this.#last = now;
		let anyone = false;
		for (const listener of this.#listeners.values()) {
			listener.analyser.getFloatTimeDomainData(this.#buffer);
			listener.state = hearVoice(listener.state, levelDb(this.#buffer), now);
			anyone ||= listener.state.speaking;
		}
		const speaking = this.#enabled && anyone;
		this.speaking = speaking;
		const next = stepLevel(this.factor, speaking, elapsed);
		if (next !== this.factor) this.factor = next;
		// Nothing to listen to and back to normal: no need to keep ticking.
		if (!this.#listeners.size && this.factor === 1 && this.#timer) {
			clearInterval(this.#timer);
			this.#timer = null;
		}
	}
}
