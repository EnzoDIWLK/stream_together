<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { RoomSession, realtimeUrl } from '#lib/sync/room-session.svelte.js';
	import { expectedPosition } from '#lib/sync/playback.js';
	import { compareFilms, fileFingerprint, type FilmPrint } from '#lib/sync/fingerprint.js';
	import { captureFramePrints } from '#lib/sync/frames.js';
	import { formatPosition } from '#lib/time/format.js';
	import { CallSession } from '#lib/call/call-session.svelte.js';
	import CallTiles from '#lib/call/CallTiles.svelte';

	const code = $derived(page.params.code ?? '');
	const session = new RoomSession();
	const call = new CallSession(session);

	// Start, restart or end the call as the partner joins, reconnects or leaves.
	$effect(() => {
		call.partnerChanged(session.partner?.id ?? null);
	});

	let name = $state(readName());
	let joined = $state(false);
	let src = $state<string | null>(null);
	let file: File | null = null;
	let override = $state(false);
	let objectUrl: string | null = null;
	let linkInput = $state('');
	let video = $state<HTMLVideoElement | null>(null);
	let duration = $state<number | null>(null);
	let position = $state(0);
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

	function readName(): string {
		try {
			return localStorage.getItem('lamplight:name') ?? '';
		} catch {
			return '';
		}
	}

	function join() {
		try {
			localStorage.setItem('lamplight:name', name.trim());
			sessionStorage.setItem(`lamplight:joined:${code}`, '1');
		} catch {
			// Private browsing: the name just isn't remembered.
		}
		session.connect(realtimeUrl(location), code, name.trim() || 'Guest');
		joined = true;
	}

	function enter(event: SubmitEvent) {
		event.preventDefault();
		join();
	}

	// Coming back to a room this tab was already in (for example after switching language): rejoin.
	onMount(() => {
		try {
			if (name.trim() && sessionStorage.getItem(`lamplight:joined:${code}`)) join();
		} catch {
			// Storage unavailable: show the name form.
		}
	});

	function pickFile(event: Event) {
		const picked = (event.currentTarget as HTMLInputElement).files?.[0];
		if (!picked) return;
		if (objectUrl) URL.revokeObjectURL(objectUrl);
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
		const current = src;
		duration = video?.duration ?? null;
		if (!current || !duration) return;
		const base = { duration, ready: true, fingerprint: null, frames: null };
		session.setMedia({ ...base, checking: true });
		const [fingerprint, frames] = await Promise.all([
			file ? fileFingerprint(file).catch(() => null) : Promise.resolve(null),
			captureFramePrints(current, duration)
		]);
		if (src !== current) return; // the film changed while checking
		session.setMedia({ ...base, checking: false, fingerprint, frames });
	}

	$effect(() => {
		session.attach(video);
		return () => session.attach(null);
	});

	// Keeps the seek bar moving without touching the video itself.
	$effect(() => {
		const id = setInterval(() => {
			if (video) position = video.currentTime;
			else if (session.anchor) position = expectedPosition(session.anchor, session.sharedNow());
		}, 250);
		return () => clearInterval(id);
	});

	onDestroy(() => {
		call.stop();
		session.disconnect();
		if (objectUrl) URL.revokeObjectURL(objectUrl);
	});

	const playing = $derived(session.anchor?.playing ?? false);
	const noFilm: FilmPrint = { duration: null, checking: false, fingerprint: null, frames: null };
	const filmCheck = $derived(
		session.partner && session.partnerMedia?.ready
			? compareFilms(session.myMedia ?? noFilm, session.partnerMedia)
			: null
	);
	const blocked = $derived(
		!override &&
			(filmCheck === 'checking' || filmCheck === 'different' || filmCheck === 'different-length')
	);
	const bufferText = $derived(
		session.anchor && !session.anchor.playing && session.anchor.reason === 'buffering'
			? session.anchor.by === session.me?.id
				? m.buffer_self()
				: m.buffer_waiting({ name: session.partner?.name ?? '' })
			: null
	);
	const callText = $derived(
		call.status === 'connecting'
			? m.call_connecting()
			: call.status === 'waiting'
				? m.call_waiting()
				: call.status === 'failed'
					? m.call_failed()
					: call.status === 'off' && call.endedByPartner
						? m.call_ended({ name: session.partner?.name ?? '' })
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
					? m.status_full()
					: null
	);
</script>

<svelte:head>
	<title>{m.room_title()}: {code}</title>
</svelte:head>

<main class="mx-auto flex max-w-6xl flex-col gap-8 px-5 pt-4 pb-24 sm:px-10">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div class="flex flex-col gap-1">
			<h1 class="font-display text-[clamp(32px,4vw,48px)] leading-tight font-normal">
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

	{#if !joined}
		<form
			class="flex max-w-xl flex-col gap-2 rounded-2xl border border-line bg-surface p-6"
			onsubmit={enter}
		>
			<label for="name" class="text-sm font-semibold">{m.room_name_label()}</label>
			<div class="flex flex-wrap gap-3">
				<input
					id="name"
					class="min-w-0 flex-[1_1_220px] rounded-xl border border-line bg-page px-4 py-3"
					bind:value={name}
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
					{session.partner ? m.partner_here({ name: session.partner.name }) : m.partner_waiting()}
				</span>
				{#if session.partner && duration && !session.partnerMedia?.ready}
					<span class="rounded-full bg-surface px-4 py-2 ring-1 ring-line">
						{m.film_partner_missing({ name: session.partner.name })}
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
						{filmCheck === 'different' ? m.film_different() : m.film_mismatch()}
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
				partnerLabel={session.partner?.name ?? ''}
				moveLabel={m.call_move()}
				floating={false}
			/>
			<section
				class="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6"
				aria-labelledby="film-title"
			>
				<h2 id="film-title" class="font-display text-2xl font-normal">{m.room_film_title()}</h2>
				<p class="text-ink-2">{m.room_film_hint()}</p>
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
				class="flex flex-col gap-3 bg-band p-3 text-on-band sm:p-4 {fullscreen
					? 'h-full w-full justify-center rounded-none'
					: 'rounded-2xl'}"
			>
				<div
					class="relative overflow-hidden rounded-xl bg-black {fullscreen ? 'min-h-0 flex-1' : ''}"
					ondblclick={() => void toggleFullscreen()}
					role="presentation"
				>
					<CallTiles
						{call}
						youLabel={m.call_you()}
						partnerLabel={session.partner?.name ?? ''}
						moveLabel={m.call_move()}
					/>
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
						{src}
						class={fullscreen ? 'h-full w-full object-contain' : 'aspect-video w-full'}
						playsinline
						preload="auto"
						onloadedmetadata={() => void checkFilm()}
					></video>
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
					class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-band-raised px-4 py-3"
				>
					<button
						type="button"
						class="flex size-11 items-center justify-center rounded-full bg-[var(--color-text-on-band)] text-[var(--color-bg-band)]"
						aria-label={playing ? m.pause() : m.play()}
						onclick={() => session.toggle()}
						disabled={session.status !== 'connected' || (blocked && !playing)}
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
						disabled={!duration || session.status !== 'connected' || blocked}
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
						class="ml-auto rounded-full border-[1.5px] border-[var(--color-border-on-band)] px-4 py-2 text-sm font-semibold text-on-band"
						onclick={changeFilm}
					>
						{m.room_film_change()}
					</button>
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
			</section>
		{/if}
	{/if}
</main>
