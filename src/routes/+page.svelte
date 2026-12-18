<script lang="ts">
	import type { Path } from '$app/types';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { differenceLabel } from '#lib/time/difference.js';
	import { localTime } from '#lib/time/dual-time.js';

	const here = 'Europe/Paris';
	const there = 'Asia/Shanghai';

	let now = $state(new Date());
	onMount(() => {
		const id = setInterval(() => (now = new Date()), 30_000);
		return () => clearInterval(id);
	});
</script>

{#if page.url.searchParams.has('deleted')}
	<p class="mx-auto max-w-6xl px-5 sm:px-10" role="status">
		<span class="inline-block rounded-2xl bg-tint px-5 py-3">{m.home_deleted()}</span>
	</p>
{/if}
<main class="mx-auto flex max-w-6xl flex-wrap items-center gap-14 px-5 pt-10 pb-24 sm:px-10">
	<div class="flex min-w-0 flex-[1_1_400px] flex-col gap-6">
		<h1 class="font-display text-[clamp(44px,6vw,80px)] leading-[1.02] font-normal tracking-tight">
			{m.hero_title()}
		</h1>
		<p class="max-w-[34em] text-lg text-ink-2">{m.hero_body()}</p>
		<a
			href={resolve(localizeHref('/room') as Path)}
			class="self-start rounded-full bg-inverse px-6 py-3.5 font-semibold text-on-inverse no-underline"
		>
			{m.home_cta()}
		</a>
		<p class="text-sm text-ink-3">{m.coming_soon()}</p>
	</div>

	<dl class="flex min-w-0 flex-[1_1_300px] flex-wrap gap-10">
		<div class="flex flex-col gap-1">
			<dt class="text-sm font-semibold">{m.clock_here()}</dt>
			<dd class="font-display text-5xl tabular-nums">{localTime(now, here)}</dd>
		</div>
		<div class="flex flex-col gap-1">
			<dt class="text-sm font-semibold">{m.clock_there()}</dt>
			<dd class="font-display text-5xl tabular-nums">{localTime(now, there)}</dd>
			<dd class="text-sm text-ink-3">{differenceLabel(now, here, there)}</dd>
		</div>
	</dl>
</main>
