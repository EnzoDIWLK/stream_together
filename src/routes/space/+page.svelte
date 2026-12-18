<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { differenceLabel } from '#lib/time/difference.js';
	import { localTime } from '#lib/time/dual-time.js';
	import { input, primaryButton, secondaryButton } from '#lib/ui/styles.js';
	import Field from '#lib/ui/Field.svelte';
	import Countdown from './Countdown.svelte';
	import FreeHours from './FreeHours.svelte';
	import Plans from './Plans.svelte';
	import Watchlist from './Watchlist.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const pasteError = $derived(
		!form || !('problem' in form) || !form.problem
			? null
			: form.problem === 'invalid'
				? m.space_paste_invalid()
				: {
						'not-found': m.join_not_found,
						expired: m.join_expired,
						used: m.join_used,
						full: m.join_full,
						'own-invite': m.join_own_invite,
						'already-paired': m.join_already_paired
					}[form.problem]()
	);
	const space = $derived(data.space);
	const names = $derived(
		Object.fromEntries(
			[space.me, ...(space.partner ? [space.partner] : [])].map((p) => [p.id, p.name])
		)
	);
	const planForm = $derived(form && 'plan' in form ? (form.plan ?? null) : null);
	const filmForm = $derived(form && 'film' in form ? (form.film ?? null) : null);

	let now = $state(new Date());
	onMount(() => {
		const id = setInterval(() => (now = new Date()), 30_000);
		return () => clearInterval(id);
	});

	// Live updates: when either of you changes something, reload the page's data.
	onMount(() => {
		let pending: ReturnType<typeof setTimeout> | undefined;
		// Several changes in a row (or our own form's reload) trigger one refresh.
		const refresh = () => {
			clearTimeout(pending);
			pending = setTimeout(() => void invalidateAll(), 150);
		};
		const events = new EventSource(resolve('/space/events'));
		let dropped = false;
		events.addEventListener('message', refresh);
		events.addEventListener('error', () => (dropped = true));
		// After a dropped connection (sleep, network change), catch up on what was missed.
		events.addEventListener('open', () => {
			if (dropped) refresh();
			dropped = false;
		});
		const onVisible = () => {
			if (document.visibilityState === 'visible') refresh();
		};
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			clearTimeout(pending);
			events.close();
			document.removeEventListener('visibilitychange', onVisible);
		};
	});
	const city = (tz: string) => tz.split('/').at(-1)?.replaceAll('_', ' ') ?? tz;
	const roomHref = $derived(resolve(localizeHref(`/room/${space.roomCode}`) as Path));
	const inviteHref = $derived(resolve(localizeHref('/space/invite') as Path));
</script>

<svelte:head><title>{m.space_title()}</title></svelte:head>

<main class="mx-auto flex max-w-6xl flex-col gap-10 px-5 pt-6 pb-24 sm:px-10">
	<div class="flex flex-col gap-2">
		<h1 class="font-display text-[clamp(36px,5vw,56px)] leading-tight font-normal">
			{m.space_title()}
		</h1>
		{#if space.partner}
			<p class="text-lg text-ink-2">{m.space_together_since({ name: space.partner.name })}</p>
		{/if}
	</div>

	<dl class="grid gap-6 sm:grid-cols-2">
		<div class="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-6">
			<dt class="text-sm font-semibold">{space.me.name}, {city(space.me.timeZone)}</dt>
			<dd class="m-0 font-display text-5xl tabular-nums">{localTime(now, space.me.timeZone)}</dd>
		</div>
		<div class="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-6">
			{#if space.partner}
				<dt class="text-sm font-semibold">{space.partner.name}, {city(space.partner.timeZone)}</dt>
				<dd class="m-0 font-display text-5xl tabular-nums">
					{localTime(now, space.partner.timeZone)}
				</dd>
				<dd class="m-0 text-sm text-ink-3">
					{differenceLabel(now, space.me.timeZone, space.partner.timeZone)}
				</dd>
			{:else}
				<dt class="text-sm font-semibold text-ink-3">{m.space_waiting_partner()}</dt>
				<dd class="m-0 pt-3">
					<a href={inviteHref} class={primaryButton}>{m.space_invite_cta()}</a>
				</dd>
			{/if}
		</div>
	</dl>

	<Countdown visit={data.nextVisit} me={space.me} partner={space.partner} {now} />

	<div class="grid items-start gap-6 lg:grid-cols-[3fr_2fr]">
		<Plans
			plans={data.plans}
			me={space.me}
			partner={space.partner}
			{names}
			values={planForm}
			problem={planForm?.problem ?? null}
		/>
		<div class="flex flex-col gap-6">
			<FreeHours
				me={space.me}
				partner={space.partner}
				hours={data.freeHours}
				{now}
				problem={!!(form && 'hoursProblem' in form)}
			/>
			<Watchlist films={data.films} {names} values={filmForm} problem={!!filmForm} />
		</div>
	</div>

	{#if !space.partner}
		<form
			method="POST"
			action="?/join"
			use:enhance
			class="flex max-w-2xl flex-col gap-3 rounded-2xl border border-line bg-surface p-6"
		>
			<Field
				id="partner-link"
				label={m.space_paste_label()}
				hint={m.space_paste_hint()}
				error={pasteError}
			>
				{#snippet children({ id, describedBy, invalid })}
					<div class="flex flex-wrap gap-3">
						<input
							{id}
							name="link"
							class="{input} min-w-0 flex-[1_1_260px]"
							value={form && 'link' in form ? form.link : ''}
							placeholder="https://…/join/…"
							autocomplete="off"
							spellcheck="false"
							required
							aria-describedby={describedBy}
							aria-invalid={invalid}
						/>
						<button type="submit" class={secondaryButton}>{m.space_paste_submit()}</button>
					</div>
				{/snippet}
			</Field>
		</form>
	{/if}

	<section class="flex flex-col items-start gap-3 rounded-2xl bg-band p-6 text-on-band sm:p-8">
		<p class="m-0 text-on-band-muted">{m.space_room_hint()}</p>
		<a href={roomHref} class="{secondaryButton} border-[var(--color-border-on-band)] text-on-band">
			{m.space_room_cta()}
		</a>
	</section>
</main>
