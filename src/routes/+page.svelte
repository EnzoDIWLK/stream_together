<script lang="ts">
	import type { Path } from '$app/types';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import checkUrl from '#lib/assets/figma/check.svg';
	import filmUrl from '#lib/assets/figma/film-scene.svg';
	import pauseUrl from '#lib/assets/figma/pause.svg';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';
	import { differenceLabel } from '#lib/time/difference.js';
	import { accentButton, primaryButton, secondaryButton } from '#lib/ui/styles.js';
	import Window from '#lib/ui/Window.svelte';

	const here = 'Europe/Paris';
	const there = 'Asia/Shanghai';
	const href = (path: string) => resolve(localizeHref(path) as Path);
	const signedIn = $derived(!!page.data.user);
	const start = $derived(href(signedIn ? '/space' : '/signup'));

	let now = $state(new Date());
	onMount(() => {
		const id = setInterval(() => (now = new Date()), 30_000);
		return () => clearInterval(id);
	});

	const steps = [
		[m.how_1_title, m.how_1_body],
		[m.how_2_title, m.how_2_body],
		[m.how_3_title, m.how_3_body]
	] as const;
	const sample = [
		[m.plans_land_1, m.plans_land_1_when],
		[m.plans_land_2, m.plans_land_2_when],
		[m.plans_land_3, m.plans_land_3_when]
	] as const;
	const promises = [m.promise_1, m.promise_2, m.promise_3, m.promise_4];
	const questions = [
		[m.faq_1_q, m.faq_1_a],
		[m.faq_2_q, m.faq_2_a],
		[m.faq_3_q, m.faq_3_a]
	] as const;
	const names: Record<string, string> = { en: 'English', zh: '中文' };
	const wrap = 'mx-auto w-full max-w-[1440px] px-5 md:px-10 xl:px-[120px]';
</script>

<svelte:head><title>{m.site_name()}: {m.hero_title()}</title></svelte:head>

{#if page.url.searchParams.has('deleted')}
	<p class="{wrap} m-0" role="status">
		<span class="inline-block rounded-lg bg-tint px-5 py-3">{m.home_deleted()}</span>
	</p>
{/if}

<main>
	<!-- Hero -->
	<section
		class="{wrap} flex flex-col gap-14 pt-10 pb-20 lg:flex-row lg:items-center lg:pt-[72px] lg:pb-[112px]"
	>
		<div class="flex min-w-0 flex-1 flex-col gap-6">
			<h1 class="m-0 text-display-xl text-ink">{m.hero_title()}</h1>
			<p class="m-0 max-w-[36em] text-body-l text-ink-2">{m.hero_body()}</p>
			<div class="flex flex-wrap gap-3">
				<a href={start} class={primaryButton}>
					{signedIn ? m.hero_cta_open() : m.hero_cta_create()}
				</a>
				<a href="#how" class={secondaryButton}>{m.hero_cta_how()}</a>
			</div>
			<p class="m-0 text-body-s text-ink-3">{m.hero_note()}</p>
		</div>
		<div class="flex items-end justify-center gap-6 sm:gap-10">
			<div class="w-[min(240px,42vw)]">
				<Window {now} timeZone={here} who={m.hero_you_toulouse()} />
			</div>
			<div class="w-[min(240px,42vw)] pt-12">
				<Window
					{now}
					timeZone={there}
					who={m.hero_vicky_beijing()}
					extra={differenceLabel(now, here, there)}
				/>
			</div>
		</div>
	</section>

	<!-- How it works -->
	<section id="how" class="scroll-mt-4 border-y border-line bg-surface">
		<div class="{wrap} flex flex-col gap-10 py-20 lg:py-[104px]">
			<h2 class="m-0 text-display-l text-ink">{m.how_title()}</h2>
			<ol class="m-0 grid list-none gap-8 p-0 md:grid-cols-3">
				{#each steps as [title, body], i (i)}
					<li class="flex flex-col gap-2.5 border-t-2 border-line-strong pt-5">
						<span class="text-heading-m text-ink-accent" aria-hidden="true">{i + 1}</span>
						<h3 class="m-0 text-label-m text-ink">{title()}</h3>
						<p class="m-0 text-body-m text-ink-2">{body()}</p>
					</li>
				{/each}
			</ol>
		</div>
	</section>

	<!-- Movie room -->
	<section class="bg-band">
		<div class="{wrap} flex flex-col gap-14 py-20 lg:flex-row lg:items-center lg:py-[112px]">
			<div class="flex min-w-0 flex-1 flex-col gap-5">
				<h2 class="m-0 text-display-l text-on-band">{m.band_title()}</h2>
				<p class="m-0 text-body-m text-on-band-muted">{m.band_body()}</p>
				<ul class="m-0 flex list-none flex-col p-0 text-body-m text-on-band-muted">
					{#each [m.band_point_1, m.band_point_2, m.band_point_3] as point, i (i)}
						<li class="flex gap-3"><span aria-hidden="true">•</span>{point()}</li>
					{/each}
				</ul>
			</div>
			<figure
				class="m-0 flex w-full max-w-[620px] flex-col gap-3"
				aria-label={m.band_player_label()}
			>
				<div class="relative aspect-[620/349] w-full overflow-hidden rounded-lg">
					<img src={filmUrl} alt="" class="absolute inset-0 size-full max-w-none" />
					{#each [[m.band_tile_you, 'bg-[#9cb094]', '4.01%'], [m.band_tile_vicky, 'bg-[#e8baa8]', '32.66%']] as const as [label, color, top] (top)}
						<span
							class="absolute left-[78.39%] grid h-[25.79%] w-[19.35%] place-items-center rounded-md border-2 border-[#f5f0e5] {color} font-display text-[clamp(14px,3.4vw,26px)] text-[#332921]"
							style:top
						>
							{label()}
						</span>
					{/each}
				</div>
				<div class="flex flex-wrap items-center gap-4 rounded-[14px] bg-band-raised px-4 py-3">
					<img src={pauseUrl} alt="" width="44" height="44" class="size-11" />
					<span class="h-1.5 w-[200px] max-w-[40%] overflow-hidden rounded-[3px] bg-track">
						<span class="block h-full w-[55%] rounded-[3px] bg-[#e8a34a]"></span>
					</span>
					<span class="text-body-s text-on-band-muted tabular-nums">{m.band_time()}</span>
					<span class="flex items-center gap-2 text-body-s text-on-band-muted">
						<span aria-hidden="true">●</span>{m.band_in_sync()}
					</span>
				</div>
			</figure>
		</div>
	</section>

	<!-- Plans -->
	<section class="{wrap} flex flex-col gap-10 py-20 lg:py-[112px]">
		<h2 class="m-0 text-display-l text-ink">{m.plans_land_title()}</h2>
		<div class="grid gap-6 md:grid-cols-2">
			<div class="flex flex-col gap-3 rounded-xl border border-line bg-surface p-8">
				<p class="m-0 text-body-s text-ink-3">{m.plans_land_next()}</p>
				<p class="m-0 text-number-countdown text-ink">{m.plans_land_days()}</p>
				<p class="m-0 text-body-m text-ink-2">{m.plans_land_visit()}</p>
			</div>
			<div class="flex flex-col gap-3 rounded-xl border border-line bg-surface p-8">
				<p class="m-0 text-body-s text-ink-3">{m.plans_land_coming()}</p>
				<ul class="m-0 flex list-none flex-col gap-3 p-0">
					{#each sample as [title, when], i (i)}
						<li class="flex items-start justify-between gap-3 border-b border-line pb-3">
							<span class="text-label-m text-ink">{title()}</span>
							<span class="text-right text-body-s whitespace-pre-line text-ink-2">{when()}</span>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	</section>

	<!-- Privacy promises -->
	<section class="border-y border-line bg-surface">
		<div class="{wrap} flex flex-col gap-10 py-20 lg:flex-row lg:gap-20 lg:py-[104px]">
			<h2 class="m-0 text-display-l text-ink lg:w-[440px] lg:shrink-0">{m.promise_title()}</h2>
			<ul class="m-0 flex flex-1 list-none flex-col gap-[18px] p-0">
				{#each promises as promise, i (i)}
					<li class="flex items-start gap-3.5 text-body-m text-ink">
						<img src={checkUrl} alt="" width="22" height="22" class="mt-0.5 size-[22px] shrink-0" />
						{promise()}
					</li>
				{/each}
				<li class="pl-9">
					<a href={href('/privacy')} class="text-label-s text-ink-accent">{m.privacy_read()}</a>
				</li>
			</ul>
		</div>
	</section>

	<!-- Questions -->
	<section class="mx-auto flex w-full max-w-[760px] flex-col gap-2 px-5 py-20 lg:py-[104px]">
		<h2 class="m-0 text-display-l text-ink">{m.faq_title()}</h2>
		{#each questions as [question, answer], i (i)}
			<details class="group border-b border-line">
				<summary
					class="flex cursor-pointer list-none items-start gap-3 py-5 text-label-m text-ink [&::-webkit-details-marker]:hidden"
				>
					<span aria-hidden="true" class="transition-transform group-open:rotate-90">▸</span>
					{question()}
				</summary>
				<p class="m-0 pb-5 pl-6 text-body-m text-ink-2">{answer()}</p>
			</details>
		{/each}
	</section>
</main>

<footer class="bg-band">
	<div class="{wrap} flex flex-col gap-10 pt-16 pb-10 md:flex-row md:items-end md:justify-between">
		<div class="flex flex-col items-start gap-5">
			<p class="m-0 text-display-l text-on-band">{m.footer_title()}</p>
			<a href={start} class={accentButton}>
				{signedIn ? m.hero_cta_open() : m.hero_cta_create()}
			</a>
		</div>
		<nav aria-label={m.nav_footer()} class="flex flex-wrap gap-6 text-body-s">
			<a href={href('/privacy')} class="text-on-band-muted">{m.nav_privacy()}</a>
			<a href={href('/terms')} class="text-on-band-muted">{m.nav_terms()}</a>
			{#each locales as locale (locale)}
				<a
					href={resolve(localizeHref('/', { locale }) as Path)}
					hreflang={locale}
					lang={locale}
					data-sveltekit-reload
					aria-current={locale === getLocale() ? 'true' : undefined}
					class="text-on-band-muted aria-[current]:font-semibold aria-[current]:text-on-band"
				>
					{names[locale]}
				</a>
			{/each}
		</nav>
	</div>
</footer>
