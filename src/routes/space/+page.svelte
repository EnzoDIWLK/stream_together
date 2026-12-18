<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { hoursAhead, localTime } from '#lib/time/dual-time.js';
	import { primaryButton, secondaryButton } from '#lib/ui/styles.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const space = $derived(data.space);

	let now = $state(new Date());
	onMount(() => {
		const id = setInterval(() => (now = new Date()), 30_000);
		return () => clearInterval(id);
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
					{m.hours_ahead({ hours: hoursAhead(now, space.me.timeZone, space.partner.timeZone) })}
				</dd>
			{:else}
				<dt class="text-sm font-semibold text-ink-3">{m.space_waiting_partner()}</dt>
				<dd class="m-0 pt-3">
					<a href={inviteHref} class={primaryButton}>{m.space_invite_cta()}</a>
				</dd>
			{/if}
		</div>
	</dl>

	<section class="flex flex-col items-start gap-3 rounded-2xl bg-band p-6 text-on-band sm:p-8">
		<p class="m-0 text-on-band-muted">{m.space_room_hint()}</p>
		<a href={roomHref} class="{secondaryButton} border-[var(--color-border-on-band)] text-on-band">
			{m.space_room_cta()}
		</a>
	</section>
</main>
