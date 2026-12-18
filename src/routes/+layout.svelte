<script lang="ts">
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';
	import { m } from '#lib/paraglide/messages.js';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	const href = (path: string) => resolve(localizeHref(path) as Path);
	const names: Record<string, string> = { en: 'English', zh: '中文' };
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{m.site_name()}</title>
</svelte:head>

<a
	href="#main"
	class="sr-only z-50 rounded-full bg-inverse px-5 py-3 font-semibold text-on-inverse focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
>
	{m.skip_to_content()}
</a>

<header
	class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6 sm:px-10"
>
	<a href={href('/')} class="font-display text-2xl text-ink no-underline">{m.site_name()}</a>
	<nav aria-label={m.site_name()} class="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
		<a href={href('/room')} class="py-2 text-ink">{m.nav_room()}</a>
		{#if data.user}
			<a href={href('/space')} class="py-2 text-ink">{m.nav_space()}</a>
			<a href={href('/settings')} class="py-2 text-ink">{m.nav_settings()}</a>
			<form method="POST" action={href('/signout')}>
				<button type="submit" class="py-2 text-ink underline">{m.nav_signout()}</button>
			</form>
		{:else}
			<a href={href('/signin')} class="py-2 text-ink">{m.nav_signin()}</a>
		{/if}
	</nav>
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

<div id="main" tabindex="-1" class="outline-none">
	{@render children()}
</div>
