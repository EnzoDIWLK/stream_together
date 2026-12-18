<script lang="ts">
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';
	import { m } from '#lib/paraglide/messages.js';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const names: Record<string, string> = { en: 'English', zh: '中文' };
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{m.site_name()}</title>
</svelte:head>

<header
	class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6 sm:px-10"
>
	<a href={resolve('/')} class="font-display text-2xl text-ink no-underline">{m.site_name()}</a>
	<a href={resolve(localizeHref('/room') as Path)} class="py-2 text-sm text-ink">{m.nav_room()}</a>
	<nav aria-label={m.language()} class="flex gap-4 text-sm">
		{#each locales as locale (locale)}
			<a
				href={resolve(localizeHref(page.url.pathname, { locale }) as Path)}
				hreflang={locale}
				data-sveltekit-reload
				aria-current={locale === getLocale() ? 'true' : undefined}
				class="py-2 text-ink aria-[current]:font-semibold"
			>
				{names[locale] ?? locale}
			</a>
		{/each}
	</nav>
</header>

{@render children()}
