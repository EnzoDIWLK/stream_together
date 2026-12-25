<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { RoomSession, realtimeUrl } from '#lib/sync/room-session.svelte.js';
	import { expectedPosition } from '#lib/sync/playback.js';
	import { compareFilms, fileFingerprint, type FilmPrint } from '#lib/sync/fingerprint.js';
	import { captureFramePrints } from '#lib/sync/frames.js';
	import { formatPosition } from '#lib/time/format.js';
	import { CallSession } from '#lib/call/call-session.svelte.js';
	import CallTiles from '#lib/call/CallTiles.svelte';
	import ChatPanel from '#lib/room/ChatPanel.svelte';
	import FilmOverlay from '#lib/room/FilmOverlay.svelte';
	import SoundControls from '#lib/room/SoundControls.svelte';
	import { RoomSound, applyLevel } from '#lib/room/sound.svelte.js';
	import { FilmDucker } from '#lib/room/ducking.svelte.js';
	import { subtitleUrl } from '#lib/sync/subtitles.js';
	import { invalidateAll } from '$app/navigation';
	import FilmPicker from '#lib/films/FilmPicker.svelte';
	import type { Film } from '#lib/server/films.js';
	import type { PageProps } from './$types';

	const code = $derived(page.params.code ?? '');
	let { data }: PageProps = $props();
	const session = new RoomSession();
	const call = new CallSession(session, {
		endForEveryone: () => data.kind === 'private',
		rememberKey: `lamplight-call:${page.params.code ?? ''}`
	});

	// After a reload, a call that was on in this tab comes back by itself.
	let resumeTried = false;
	$effect(() => {
		if (session.status !== 'connected' || resumeTried) return;
		resumeTried = true;
		if (call.wantsResume && call.status === 'off') void call.start();
	});
	// Leaving or reloading the page leaves the call without ending it for the others, and a tab
	// coming back to the front checks its connections at once.
	$effect(() => {
		const leave = () => call.leave();
		const visible = () => {
			if (document.visibilityState === 'visible') call.checkNow();
		};
		window.addEventListener('pagehide', leave);
		document.addEventListener('visibilitychange', visible);
		return () => {
			window.removeEventListener('pagehide', leave);
			document.removeEventListener('visibilitychange', visible);
		};
	});

	// Start, restart or end call connections as people arrive, reconnect or leave.
	$effect(() => {
		call.peersChanged(session.peers.map((p) => p.id));
	});

	/** Everyone else's names, by id. */
	const names = $derived(Object.fromEntries(session.peers.map((p) => [p.id, p.name])));
	const list = (ids: string[]) => ids.map((id) => names[id] ?? '').join(', ');

	// Guest rooms ask for a name; private rooms use the account's.
	let guestName = $state(readName());
	let entered = $state(false);

	function readName(): string {
		try {
			return localStorage.getItem('lamplight:name') ?? '';
		} catch {
			return '';
		}
	}

	function enterGuest(event?: SubmitEvent) {
		event?.preventDefault();
		const name = guestName.trim() || 'Guest';
		try {
			localStorage.setItem('lamplight:name', name);
			sessionStorage.setItem(`lamplight:joined:${code}`, '1');
		} catch {
			// Private browsing: the name just isn't remembered.
		}
		session.connect(realtimeUrl(location), code, { name });
		entered = true;
	}
	let src = $state<string | null>(null);
	let file: File | null = null;
	/** A film streamed from this server (library or shared), when one is picked. */
	let serverFilm: Film | null = null;

	/** Plays a film from the server. Both sides get the same fingerprint for the same film. */
	function pickServerFilm(film: Film) {
		if (objectUrl) URL.revokeObjectURL(objectUrl);
		objectUrl = null;
		file = null;
		serverFilm = film;
		src = `/films/${film.id}`;
		override = false;
	}

	async function serverFingerprint(film: Film): Promise<string> {
		const digest = await crypto.subtle.digest(
			'SHA-256',
			new TextEncoder().encode(`lamplight-film:${film.id}`)
		);
		const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
		return `${film.size}:${hex}`;
	}

	// A film your partner shares while you're in the room shows up without reloading.
	onMount(() => {
		if (data.kind !== 'private') return;
		const events = new EventSource('/space/events');
		events.addEventListener('message', () => void invalidateAll());
		return () => events.close();
	});
	let override = $state(false);
	let objectUrl: string | null = null;
	let linkInput = $state('');
	let video = $state<HTMLVideoElement | null>(null);

	/** This person's own mix: film and voices, each with its own level. */
	const sound = new RoomSound();
	// The film gets quieter while someone on the call talks (when that's switched on).
	const ducker = new FilmDucker();
	$effect(() => {
		ducker.watch(Object.values(call.remoteStreams), sound.duck && !sound.voiceMuted);
	});
	$effect(() => {
		// Audio can only start after a click or key press.
		const wake = () => ducker.resume();
		window.addEventListener('pointerdown', wake);
		window.addEventListener('keydown', wake);
		return () => {
			window.removeEventListener('pointerdown', wake);
			window.removeEventListener('keydown', wake);
			ducker.stop();
		};
	});
	$effect(() => {
		if (video) applyLevel(video, sound.film * ducker.factor, sound.filmMuted);
	});
	const voiceLabel = $derived(
		data.kind === 'private' && data.partnerName
			? m.sound_voice({ name: data.partnerName })
			: m.sound_voices()
	);
	let duration = $state<number | null>(null);
	let position = $state(0);
	/** This person's own subtitles (a blob: URL), and whether they show. */
	let subsUrl = $state<string | null>(null);
	let subsOn = $state(true);
	let subsError = $state(false);
	let resumedAt = $state<number | null>(null);

	async function pickSubtitles(event: Event) {
		const picked = (event.currentTarget as HTMLInputElement).files?.[0];
		(event.currentTarget as HTMLInputElement).value = '';
		if (!picked) return;
		const url = await subtitleUrl(picked).catch(() => null);
		subsError = !url;
		if (!url) return;
		if (subsUrl) URL.revokeObjectURL(subsUrl);
		subsUrl = url;
		subsOn = true;
	}

	// Picture-in-picture for the partner's camera, mostly for phones (the film stays full width).
	const pipSupported =
		typeof document !== 'undefined' &&
		(document.pictureInPictureEnabled ||
			'webkitSupportsPresentationMode' in HTMLVideoElement.prototype);
	async function startPip() {
		const remote = document.querySelector<HTMLVideoElement>('video[data-remote-video]');
		if (!remote) return;
		if (document.pictureInPictureEnabled) {
			await remote.requestPictureInPicture().catch(() => undefined);
			return;
		}
		const safari = remote as unknown as { webkitSetPresentationMode?: (mode: string) => void };
		safari.webkitSetPresentationMode?.('picture-in-picture');
	}
	let copied = $state(false);
	let player = $state<HTMLElement | null>(null);
	let fullscreen = $state(false);

	/** Full screen for the whole player (film, faces and controls); iPhone falls back to the video alone. */
	async function toggleFullscreen() {
		if (document.fullscreenElement) {
			await document.exitFullscreen();
			return;
		}
		if (player && document.fullscreenEnabled) {
			await player.requestFullscreen().catch(() => undefined);
			return;
		}
		// iPhone Safari has no element full screen, only the video's own (older, prefixed) one.
		const legacy = video as unknown as { webkitEnterFullscreen?: () => void } | null;
		legacy?.webkitEnterFullscreen?.();
	}

	$effect(() => {
		const update = () =>
			(fullscreen = document.fullscreenElement !== null && document.fullscreenElement === player);
		document.addEventListener('fullscreenchange', update);
		return () => document.removeEventListener('fullscreenchange', update);
	});

	// In full screen the controls fade out after a few quiet seconds while the film plays, and come
	// back with any mouse move, tap or key. They stay while hovered, focused or paused.
	const IDLE_MS = 3000;
	let idle = $state(false);
	let overControls = $state(false);
	/** Only keyboard focus keeps them: a click leaves the clicked button focused. */
	let focusInControls = $state(false);
	/** The Sound panel is open. */
	let menuOpen = $state(false);
	let idleTimer: ReturnType<typeof setTimeout> | undefined;
	function wake() {
		idle = false;
		clearTimeout(idleTimer);
		idleTimer = setTimeout(() => (idle = true), IDLE_MS);
	}
	$effect(() => {
		if (fullscreen) wake();
		else {
			clearTimeout(idleTimer);
			idle = false;
		}
	});
	onDestroy(() => clearTimeout(idleTimer));
	// Any pointer movement or tap in the full-screen player brings the controls back.
	$effect(() => {
		const el = player;
		if (!el || !fullscreen) return;
		el.addEventListener('pointermove', wake);
		el.addEventListener('pointerdown', wake);
		return () => {
			el.removeEventListener('pointermove', wake);
			el.removeEventListener('pointerdown', wake);
		};
	});

	// In full screen the chat sits beside the film, like a live stream. It can be hidden; the
	// choice is remembered. Enter opens it and puts the cursor in the message box.
	const CHAT_KEY = 'lamplight-fullscreen-chat';
	let chatOpen = $state(true);
	onMount(() => {
		try {
			const saved = localStorage.getItem(CHAT_KEY);
			chatOpen = saved === null ? window.innerWidth >= 900 : saved === 'open';
		} catch {
			chatOpen = window.innerWidth >= 900;
		}
	});
	function setChat(open: boolean) {
		chatOpen = open;
		try {
			localStorage.setItem(CHAT_KEY, open ? 'open' : 'closed');
		} catch {
			// Not remembered.
		}
	}
	async function focusChat() {
		setChat(true);
		await tick();
		document.getElementById('chat-input')?.focus();
	}
	function fullscreenKeys(event: KeyboardEvent) {
		if (!fullscreen) return;
		wake();
		const target = event.target as HTMLElement | null;
		const typing = target?.closest('input, textarea, select, button, summary, [contenteditable]');
		if (event.key === 'Enter' && !typing) {
			event.preventDefault();
			void focusChat();
		}
	}

	/** Asks the site for a room ticket; it only gives one to the two people of this room's space. */
	async function fetchTicket(): Promise<string | null> {
		const res = await fetch(resolve('/room/[code]/ticket', { code }));
		if (!res.ok) return null;
		const body = (await res.json()) as { ticket?: string };
		return body.ticket ?? null;
	}

	onMount(() => {
		if (data.kind === 'private') {
			session.connect(realtimeUrl(location), code, { ticket: fetchTicket });
			entered = true;
			return;
		}
		guestName ||= data.myName ?? '';
		// Coming back to a guest room this tab was already in (e.g. after switching language): rejoin.
		try {
			if (guestName.trim() && sessionStorage.getItem(`lamplight:joined:${code}`)) enterGuest();
		} catch {
			// Storage unavailable: show the name form.
		}
	});

	function pickFile(event: Event) {
		const picked = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!picked) return;
		if (objectUrl) URL.revokeObjectURL(objectUrl);
		serverFilm = null;
		file = picked;
		objectUrl = URL.createObjectURL(picked);
		src = objectUrl;
		override = false;
	}

	/** Goes back to the film chooser and tells the partner this side has no film open. */
	function changeFilm() {
		if (objectUrl) URL.revokeObjectURL(objectUrl);
		objectUrl = null;
		file = null;
		serverFilm = null;
		src = null;
		duration = null;
		override = false;
		session.setMedia({
			duration: null,
			ready: false,
			checking: false,
			fingerprint: null,
			frames: null
		});
	}

	function useLink(event: SubmitEvent) {
		event.preventDefault();
		if (!linkInput.trim()) return;
		file = null;
		serverFilm = null;
		src = linkInput.trim();
		override = false;
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(location.href);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}

	/** Reports the film right away, then again once its fingerprints are computed. */
	async function checkFilm() {
		// Coming back from "Just us": same film, just reloaded. Put it back at the shared position.
		if (restoring) {
			restoring = false;
			duration = video?.duration ?? duration;
			session.attach(video);
			return;
		}
		const current = src;
		duration = video?.duration ?? null;
		if (!current || !duration) return;
		const base = { duration, ready: true, fingerprint: null, frames: null };
		session.setMedia({ ...base, checking: true });
		const [fingerprint, frames] = await Promise.all([
			file
				? fileFingerprint(file).catch(() => null)
				: serverFilm
					? serverFingerprint(serverFilm)
					: Promise.resolve(null),
			captureFramePrints(current, duration)
		]);
		if (src !== current) return; // the film changed while checking
		session.setMedia({ ...base, checking: false, fingerprint, frames });
		// The server no longer knows where this room was (it restarted): pick up where this
		// device left off.
		if (!session.anchor && session.status === 'connected') {
			const saved = session.savedPosition(duration);
			if (saved !== null && saved > 5 && saved < duration - 5) {
				session.seek(saved);
				resumedAt = saved;
			}
		}
	}

	$effect(() => {
		session.attach(video);
		return () => session.attach(null);
	});

	// Keeps the seek bar moving without touching the video itself.
	$effect(() => {
		const id = setInterval(() => {
			if (video && !unloaded) position = video.currentTime;
			else if (session.anchor) position = expectedPosition(session.anchor, session.sharedNow());
		}, 250);
		return () => clearInterval(id);
	});

	onDestroy(() => {
		call.leave();
		session.disconnect();
		if (objectUrl) URL.revokeObjectURL(objectUrl);
		if (subsUrl) URL.revokeObjectURL(subsUrl);
	});

	const playing = $derived(session.anchor?.playing ?? false);

	// "Just us": the film pauses for everyone and stops loading, so the whole connection goes to
	// the call. Only films loaded over the network need unloading; a file on the device costs nothing.
	const networkFilm = $derived(!!src && !src.startsWith('blob:'));
	const unloaded = $derived(call.focus && networkFilm);
	let restoring = false;
	let wasUnloaded = false;
	$effect(() => {
		if (!video) return;
		if (unloaded && !wasUnloaded) {
			wasUnloaded = true;
			video.pause();
			video.load(); // the src is gone: this stops the download
		} else if (!unloaded && wasUnloaded) {
			wasUnloaded = false;
			restoring = true;
		}
	});
	function setJustUs(on: boolean) {
		if (on && playing) session.pause();
		call.setFocus(on);
	}
	const controlsHidden = $derived(
		fullscreen && idle && playing && !overControls && !focusInControls && !menuOpen
	);
	const noFilm: FilmPrint = { duration: null, checking: false, fingerprint: null, frames: null };
	/** My film compared with each person's who has opened theirs. */
	const filmChecks = $derived(
		session.peers.flatMap((p) => {
			const theirs = session.peerMedia[p.id];
			return theirs?.ready
				? [{ id: p.id, result: compareFilms(session.myMedia ?? noFilm, theirs) }]
				: [];
		})
	);
	const mismatch = $derived(
		filmChecks.find((c) => c.result === 'different' || c.result === 'different-length') ?? null
	);
	const filmCheck = $derived(
		!filmChecks.length
			? null
			: mismatch
				? mismatch.result
				: filmChecks.some((c) => c.result === 'checking')
					? 'checking'
					: filmChecks.every((c) => c.result === 'same-file')
						? 'same-file'
						: filmChecks.every((c) => c.result === 'same-file' || c.result === 'same-film')
							? 'same-film'
							: 'unknown'
	);
	const missingFilm = $derived(
		session.peers.filter((p) => !session.peerMedia[p.id]?.ready).map((p) => p.id)
	);
	const blocked = $derived(!override && (filmCheck === 'checking' || mismatch !== null));
	const bufferText = $derived(
		session.anchor && !session.anchor.playing && session.anchor.reason === 'buffering'
			? session.anchor.by === session.me?.id
				? m.buffer_self()
				: m.buffer_waiting({ name: names[session.anchor.by] ?? '' })
			: null
	);
	const callText = $derived(
		call.status === 'connecting'
			? m.call_connecting()
			: call.status === 'reconnecting'
				? m.call_reconnecting()
				: call.status === 'waiting'
					? m.call_waiting()
					: call.status === 'failed'
						? m.call_failed()
						: call.status === 'off' && call.endedBy
							? m.call_ended({ name: names[call.endedBy] ?? '' })
							: call.status === 'denied'
								? {
										blocked: m.call_denied(),
										'not-found': m.call_not_found(),
										'in-use': m.call_in_use(),
										insecure: m.call_insecure(),
										other: m.call_other()
									}[call.problem ?? 'other']
								: null
	);
	const statusText = $derived(
		session.status === 'connecting'
			? m.status_connecting()
			: session.status === 'reconnecting'
				? m.status_reconnecting()
				: session.status === 'full'
					? data.kind === 'guest'
						? m.status_full_guest()
						: m.status_full()
					: null
	);
</script>

<svelte:head>
	<title>{m.room_title()}: {code}</title>
</svelte:head>

<main class="mx-auto flex max-w-6xl flex-col gap-8 px-5 pt-4 pb-24 sm:px-10">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div class="flex flex-col gap-1">
			<h1 class="text-display-l">
				{m.room_title()}
			</h1>
			<p class="text-sm text-ink-3">{code}</p>
		</div>
		<button
			type="button"
			class="rounded-full border-[1.5px] border-line-strong px-5 py-2.5 font-semibold"
			onclick={copyLink}
			aria-live="polite"
		>
			{copied ? m.room_copied() : m.room_copy_link()}
		</button>
	</div>

	{#if data.kind === 'guest'}
		<p class="m-0 text-sm text-ink-3">{m.room_guest_badge()}</p>
	{:else if !data.partnerName}
		<p class="m-0 rounded-2xl bg-tint px-5 py-4">{m.room_partner_not_joined()}</p>
	{/if}

	{#if session.status === 'denied' || session.status === 'replaced'}
		<div class="flex flex-wrap items-center gap-4 rounded-2xl bg-tint px-6 py-5" role="alert">
			<p class="m-0 text-lg">
				{session.status === 'denied' ? m.status_denied() : m.status_replaced()}
			</p>
			{#if session.status === 'replaced'}
				<button
					type="button"
					class="rounded-full bg-inverse px-5 py-2.5 font-semibold text-on-inverse"
					onclick={() => location.reload()}
				>
					{m.room_use_here()}
				</button>
			{/if}
		</div>
	{:else if !entered}
		<form
			class="flex max-w-xl flex-col gap-2 rounded-2xl border border-line bg-surface p-6"
			onsubmit={enterGuest}
		>
			<label for="guest-name" class="text-sm font-semibold">{m.room_name_label()}</label>
			<div class="flex flex-wrap gap-3">
				<input
					id="guest-name"
					class="min-w-0 flex-[1_1_220px] rounded-xl border border-line bg-page px-4 py-3"
					bind:value={guestName}
					maxlength="32"
					autocomplete="given-name"
					required
				/>
				<button
					type="submit"
					class="rounded-full bg-inverse px-6 py-3 font-semibold text-on-inverse"
				>
					{m.room_enter()}
				</button>
			</div>
		</form>
	{:else}
		<div class="flex flex-wrap gap-3 text-sm" aria-live="polite">
			{#if statusText}
				<span class="rounded-full bg-tint px-4 py-2">{statusText}</span>
			{:else}
				<span class="rounded-full bg-surface px-4 py-2 ring-1 ring-line">
					{session.peers.length
						? m.people_here({ names: list(session.peers.map((p) => p.id)) })
						: data.kind === 'guest'
							? m.guest_waiting()
							: m.partner_waiting()}
				</span>
				{#if duration && missingFilm.length}
					<span class="rounded-full bg-surface px-4 py-2 ring-1 ring-line">
						{m.film_partner_missing_names({ names: list(missingFilm) })}
					</span>
				{/if}
				{#if filmCheck === 'checking'}
					<span class="rounded-full bg-surface px-4 py-2 ring-1 ring-line">
						{m.film_checking()}
					</span>
				{:else if filmCheck === 'same-file'}
					<span class="rounded-full bg-surface px-4 py-2 text-ink-success ring-1 ring-line">
						{m.film_same_file()}
					</span>
				{:else if filmCheck === 'same-film'}
					<span class="rounded-full bg-surface px-4 py-2 text-ink-success ring-1 ring-line">
						{m.film_same_film()}
					</span>
				{:else if filmCheck === 'unknown'}
					<span class="rounded-full bg-surface px-4 py-2 ring-1 ring-line">{m.film_unknown()}</span>
				{:else if filmCheck === 'different' || filmCheck === 'different-length'}
					<span
						class="flex flex-wrap items-center gap-3 rounded-2xl bg-tint px-4 py-2 text-ink-error"
					>
						{mismatch?.result === 'different'
							? m.film_different_named({ name: names[mismatch.id] ?? '' })
							: m.film_mismatch_named({ name: names[mismatch?.id ?? ''] ?? '' })}
						{#if !override}
							<button
								type="button"
								class="font-semibold underline"
								onclick={() => (override = true)}
							>
								{m.play_anyway()}
							</button>
						{/if}
						{#if src}
							<button
								type="button"
								class="rounded-full bg-inverse px-4 py-2 font-semibold text-on-inverse"
								onclick={changeFilm}
							>
								{m.room_film_change()}
							</button>
						{/if}
					</span>
				{/if}
				{#if session.clock}
					<span class="px-2 py-2 text-ink-3">
						{m.network_delay({ ms: Math.round(session.clock.rtt) })}
					</span>
				{/if}
			{/if}
		</div>

		<div class="flex flex-wrap items-center gap-3" aria-live="polite">
			{#if call.status === 'off' || call.status === 'denied'}
				<button
					type="button"
					class="inline-flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-line-strong px-5 font-semibold"
					onclick={() => void call.start()}
					disabled={session.status !== 'connected'}
				>
					<svg
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<rect x="2" y="6" width="14" height="12" rx="2" /><path d="M16 10l6-3v10l-6-3" />
					</svg>
					{m.call_start()}
				</button>
			{:else}
				<button
					type="button"
					class="min-h-11 rounded-full border-[1.5px] border-line-strong px-4 font-semibold"
					aria-pressed={!call.micOn}
					onclick={() => call.toggleMic()}
				>
					{call.micOn ? m.call_mute() : m.call_unmute()}
				</button>
				<button
					type="button"
					class="min-h-11 rounded-full border-[1.5px] border-line-strong px-4 font-semibold"
					aria-pressed={!call.cameraOn}
					onclick={() => call.toggleCamera()}
				>
					{call.cameraOn ? m.call_camera_off() : m.call_camera_on()}
				</button>
				<button
					type="button"
					class="min-h-11 rounded-full bg-[var(--clay-700)] px-4 font-semibold text-[var(--linen-50)]"
					onclick={() => call.stop()}
				>
					{m.call_end()}
				</button>
			{/if}
			{#if pipSupported && Object.keys(call.remoteStreams).length}
				<button
					type="button"
					class="min-h-11 rounded-full border-[1.5px] border-line-strong px-4 font-semibold"
					onclick={() => void startPip()}
				>
					{m.pip_start()}
				</button>
			{/if}
			{#if callText}
				<span
					class="text-sm {call.status === 'failed' || call.status === 'denied'
						? 'text-ink-error'
						: 'text-ink-3'}"
				>
					{callText}
				</span>
			{/if}
		</div>

		{#if !src}
			<CallTiles
				{call}
				youLabel={m.call_you()}
				{names}
				moveLabel={m.call_move()}
				floating={false}
				{sound}
			/>
			<section
				class="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6"
				aria-labelledby="film-title"
			>
				<h2 id="film-title" class="text-heading-m">{m.room_film_title()}</h2>
				<p class="text-ink-2">{m.room_film_hint()}</p>
				{#if data.kind === 'private'}
					<FilmPicker
						library={data.library}
						shared={data.shared}
						usage={data.usage}
						quota={data.quota}
						myId={data.myId}
						partnerName={data.partnerName}
						onPick={pickServerFilm}
					/>
					<h3 class="m-0 pt-2 text-label-m">{m.room_or()}</h3>
				{/if}
				<div class="flex flex-col gap-2">
					<span class="text-sm font-semibold" id="film-file-label">{m.room_film_file()}</span>
					<input
						id="film-file"
						type="file"
						accept="video/*"
						class="peer sr-only"
						aria-labelledby="film-file-label film-file-button"
						onchange={pickFile}
					/>
					<label
						id="film-file-button"
						for="film-file"
						class="inline-flex min-h-12 cursor-pointer items-center gap-2 self-start rounded-full bg-inverse px-6 font-semibold text-on-inverse peer-focus-visible:outline-3 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-[var(--color-border-focus)]"
					>
						<svg
							width="18"
							height="18"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							aria-hidden="true"
						>
							<path d="M12 5v14M5 12h14" />
						</svg>
						{m.room_film_choose()}
					</label>
				</div>
				<form class="flex flex-col gap-2" onsubmit={useLink}>
					<label for="film-url" class="text-sm font-semibold">{m.room_film_url()}</label>
					<div class="flex flex-wrap gap-3">
						<input
							id="film-url"
							type="url"
							class="min-w-0 flex-[1_1_240px] rounded-xl border border-line bg-page px-4 py-3"
							bind:value={linkInput}
							placeholder="https://"
						/>
						<button
							type="submit"
							class="rounded-full border-[1.5px] border-line-strong px-5 py-3 font-semibold"
						>
							{m.room_film_use_url()}
						</button>
					</div>
				</form>
			</section>
		{:else}
			<section
				bind:this={player}
				class="flex bg-band text-on-band {fullscreen
					? 'relative h-full w-full flex-row rounded-none'
					: 'flex-col rounded-2xl p-3 sm:p-4'}"
			>
				<div class={fullscreen ? 'relative flex min-w-0 flex-1 flex-col' : 'flex flex-col gap-3'}>
					<div
						class="relative overflow-hidden bg-black {fullscreen
							? 'min-h-0 flex-1'
							: 'rounded-xl'} {controlsHidden ? 'cursor-none' : ''} {call.focus && !fullscreen
							? 'min-h-[min(75vh,640px)]'
							: ''}"
						ondblclick={() => void toggleFullscreen()}
						role="presentation"
					>
						{#if call.focus}
							<div class="absolute inset-0 z-[5] flex flex-col bg-black" aria-live="polite">
								<div class="min-h-0 flex-1">
									<CallTiles
										{call}
										youLabel={m.call_you()}
										{names}
										moveLabel={m.call_move()}
										floating={false}
										stage
										{sound}
									/>
								</div>
								<div
									class="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-4 pt-1 pb-3 text-center text-sm text-on-band-muted"
								>
									<span>{m.justus_text()}</span>
									{#if call.status === 'off' || call.status === 'denied'}
										<button
											type="button"
											class="rounded-full bg-[var(--color-text-on-band)] px-4 py-2 text-sm font-semibold text-[var(--color-bg-band)]"
											onclick={() => void call.start()}
										>
											{m.call_start()}
										</button>
									{/if}
									<button
										type="button"
										class="rounded-full border-[1.5px] border-[var(--color-border-on-band)] px-4 py-2 text-sm font-semibold text-on-band"
										onclick={() => setJustUs(false)}
									>
										{m.justus_back()}
									</button>
								</div>
							</div>
						{:else}
							<CallTiles {call} youLabel={m.call_you()} {names} moveLabel={m.call_move()} {sound} />
						{/if}
						<FilmOverlay {session} showChat={!(fullscreen && chatOpen)} />
						{#if bufferText}
							<p
								class="absolute inset-x-0 bottom-0 z-10 m-0 bg-black/60 px-4 py-2 text-center text-sm"
							>
								{bufferText}
							</p>
						{/if}
						<!-- svelte-ignore a11y_media_has_caption -->
						<video
							bind:this={video}
							src={unloaded ? undefined : src}
							class={fullscreen ? 'h-full w-full object-contain' : 'aspect-video w-full'}
							playsinline
							preload="auto"
							onloadedmetadata={() => void checkFilm()}
						>
							{#if subsUrl && subsOn}
								<track
									kind="subtitles"
									src={subsUrl}
									srclang={getLocale()}
									label={m.subs_add()}
									default
								/>
							{/if}
						</video>
						{#if session.needsTap}
							<button
								type="button"
								class="absolute inset-0 flex items-center justify-center bg-black/60 px-6 text-center text-lg font-semibold"
								onclick={() => session.resume()}
							>
								{m.tap_to_start()}
							</button>
						{/if}
					</div>
					<div
						class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-band-raised px-4 py-3 {fullscreen
							? 'absolute inset-x-3 bottom-3 z-30 shadow-lg transition-[opacity,translate] duration-300 motion-reduce:transition-none'
							: ''} {controlsHidden ? 'pointer-events-none translate-y-3 opacity-0' : ''}"
						role="group"
						aria-label={m.player_controls()}
						onpointerenter={() => (overControls = true)}
						onpointerleave={() => (overControls = false)}
						onfocusin={(e) => (focusInControls = (e.target as Element).matches(':focus-visible'))}
						ontogglecapture={(e) => (menuOpen = (e.target as HTMLDetailsElement).open)}
						onfocusout={(e) => {
							if (!e.currentTarget.contains(e.relatedTarget as Node | null))
								focusInControls = false;
						}}
					>
						<button
							type="button"
							class="flex size-11 items-center justify-center rounded-full bg-[var(--color-text-on-band)] text-[var(--color-bg-band)]"
							aria-label={playing ? m.pause() : m.play()}
							onclick={() => session.toggle()}
							disabled={session.status !== 'connected' || (blocked && !playing) || call.focus}
						>
							{#if playing}
								<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
									<rect x="3" y="2" width="3.5" height="12" rx="1" fill="currentColor" /><rect
										x="9.5"
										y="2"
										width="3.5"
										height="12"
										rx="1"
										fill="currentColor"
									/>
								</svg>
							{:else}
								<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
									<path d="M4 2.5v11l9.5-5.5z" fill="currentColor" />
								</svg>
							{/if}
						</button>
						<input
							type="range"
							class="min-w-0 flex-[1_1_160px] accent-[var(--color-bg-accent)]"
							aria-label={m.seek_label()}
							min="0"
							max={duration ?? 0}
							step="1"
							value={position}
							onchange={(e) => session.seek(Number(e.currentTarget.value))}
							disabled={!duration || session.status !== 'connected' || blocked || call.focus}
						/>
						<span class="text-sm text-on-band-muted tabular-nums">
							{formatPosition(position)} / {formatPosition(duration ?? 0)}
						</span>
						<span class="flex items-center gap-2 text-sm text-on-band-muted">
							<span
								class="size-2 rounded-full {session.sync === 'in-sync'
									? 'bg-[var(--sage-400)]'
									: 'bg-accent'}"
								aria-hidden="true"
							></span>
							{session.sync === 'in-sync'
								? m.sync_in()
								: session.sync === 'catching-up'
									? m.sync_catching()
									: m.sync_waiting()}
						</span>
						<button
							type="button"
							class="flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-4 py-2 text-sm font-semibold {call.focus
								? 'border-transparent bg-[var(--color-text-on-band)] text-[var(--color-bg-band)]'
								: 'border-[var(--color-border-on-band)] text-on-band'}"
							aria-pressed={call.focus}
							title={m.justus_hint()}
							onclick={() => setJustUs(!call.focus)}
						>
							<svg
								width="16"
								height="16"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="M15 10l4.5-3v10L15 14" /><rect x="3" y="6" width="12" height="12" rx="2" />
							</svg>
							{m.justus_button()}
						</button>
						<SoundControls {sound} {voiceLabel} />
						<input
							id="subs-file"
							type="file"
							accept=".srt,.vtt,text/vtt"
							class="peer sr-only"
							onchange={(e) => void pickSubtitles(e)}
						/>
						<label
							for="subs-file"
							class="ml-auto cursor-pointer rounded-full border-[1.5px] border-[var(--color-border-on-band)] px-4 py-2 text-sm font-semibold text-on-band peer-focus-visible:outline-3 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-[var(--color-border-focus)]"
							title={m.subs_hint()}
						>
							{subsUrl ? m.subs_change() : m.subs_add()}
						</label>
						{#if subsUrl}
							<button
								type="button"
								class="rounded-full border-[1.5px] border-[var(--color-border-on-band)] px-4 py-2 text-sm font-semibold text-on-band"
								aria-pressed={subsOn}
								onclick={() => (subsOn = !subsOn)}
							>
								{subsOn ? m.subs_off() : m.subs_on()}
							</button>
						{/if}
						<button
							type="button"
							class="rounded-full border-[1.5px] border-[var(--color-border-on-band)] px-4 py-2 text-sm font-semibold text-on-band"
							onclick={changeFilm}
						>
							{m.room_film_change()}
						</button>
						{#if fullscreen}
							<button
								type="button"
								class="flex size-11 items-center justify-center rounded-full border-[1.5px] border-[var(--color-border-on-band)] text-on-band"
								aria-label={chatOpen ? m.chat_hide() : m.chat_show()}
								aria-pressed={chatOpen}
								onclick={() => setChat(!chatOpen)}
							>
								<svg
									width="18"
									height="18"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
								</svg>
							</button>
						{/if}
						<button
							type="button"
							class="flex size-11 items-center justify-center rounded-full border-[1.5px] border-[var(--color-border-on-band)] text-on-band"
							aria-label={fullscreen ? m.fullscreen_exit() : m.fullscreen_enter()}
							aria-pressed={fullscreen}
							onclick={() => void toggleFullscreen()}
						>
							<svg
								width="18"
								height="18"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								{#if fullscreen}
									<path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" />
								{:else}
									<path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6" />
								{/if}
							</svg>
						</button>
					</div>
				</div>
				{#if fullscreen && chatOpen}
					<aside
						class="absolute inset-y-0 right-0 z-40 flex w-[min(340px,85vw)] lg:static lg:w-[340px] lg:shrink-0"
						aria-label={m.chat_title()}
					>
						<ChatPanel {session} variant="sidebar" onClose={() => setChat(false)} />
					</aside>
				{/if}
			</section>
			{#if subsError || resumedAt !== null}
				<p class="m-0 text-body-s {subsError ? 'text-ink-error' : 'text-ink-3'}" role="status">
					{subsError ? m.subs_bad() : m.resume_note({ pos: formatPosition(resumedAt ?? 0) })}
				</p>
			{/if}
		{/if}
		{#if !fullscreen}
			<ChatPanel {session} />
		{/if}
	{/if}
</main>

<svelte:window onkeydown={fullscreenKeys} />
