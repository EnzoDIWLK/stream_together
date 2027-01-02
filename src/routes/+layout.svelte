<script lang="ts">
	import type { Path } from '$app/types';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { deLocalizeHref, getLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';
	import { m } from '#lib/paraglide/messages.js';
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	const href = (path: string) => resolve(localizeHref(path) as Path);
	const short: Record<string, string> = { en: 'EN', zh: '中文' };
	const full: Record<string, string> = { en: 'English', zh: '中文' };

	interface Item {
		path: string;
		label: () => string;
	}
	const items = $derived<Item[]>(
		data.user
			? [
					{ path: '/space', label: m.nav_home },
					{ path: '/room', label: m.nav_room },
					{ path: '/space/films', label: m.nav_films },
					{ path: '/space/plans', label: m.nav_plans },
					{ path: '/settings', label: m.nav_settings },
					...(data.user.admin ? [{ path: '/admin', label: m.nav_admin }] : [])
				]
			: [
					{ path: '/#how', label: m.nav_how },
					{ path: '/room', label: m.nav_room },
					{ path: '/privacy', label: m.nav_privacy }
				]
	);
	const current = $derived(deLocalizeHref(page.url.pathname));
	// Home (/space) isn't current on the sub-pages that have their own menu entry.
	const isCurrent = (path: string) =>
		!path.includes('#') &&
		(current === path ||
			(current.startsWith(`${path}/`) &&
				!(path === '/space' && /^\/space\/(plans|films)/.test(current))));
	const onLanding = $derived(page.route.id === '/');

	// Phone menu: closed after every navigation and with Escape.
	let menuOpen = $state(false);
	afterNavigate(() => (menuOpen = false));
	const onKey = (event: KeyboardEvent) => {
		if (event.key === 'Escape') menuOpen = false;
	};
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{m.site_name()}</title>
</svelte:head>

<svelte:window onkeydown={onKey} />

<a
	href="#main"
	class="sr-only z-50 rounded-full bg-inverse px-5 py-3 text-label-m text-on-inverse focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
>
	{m.skip_to_content()}
</a>

{#snippet languages(stacked: boolean)}
	<div
		class="flex items-center gap-1 {stacked ? 'px-4 py-2' : ''}"
		aria-label={m.language()}
		role="group"
	>
		{#each locales as locale, i (locale)}
			{#if i > 0}<span aria-hidden="true" class="text-ink-3">/</span>{/if}
			<a
				href={resolve(localizeHref(page.url.pathname, { locale }) as Path)}
				hreflang={locale}
				lang={locale}
				data-sveltekit-reload
				aria-label={short[locale] === full[locale] ? undefined : `${short[locale]} ${full[locale]}`}
				aria-current={locale === getLocale() ? 'true' : undefined}
				class="rounded-full px-1.5 py-2 text-body-s text-ink-2 no-underline aria-[current]:font-semibold aria-[current]:text-ink"
			>
				{short[locale] ?? locale}
			</a>
		{/each}
	</div>
{/snippet}

{#snippet links(stacked: boolean)}
	{#each items as item (item.path)}
		<a
			href={href(item.path)}
			aria-current={isCurrent(item.path) ? 'page' : undefined}
			class="flex min-h-11 items-center rounded-full px-4 text-body-s text-ink no-underline hover:bg-tint aria-[current=page]:bg-inverse aria-[current=page]:text-label-s aria-[current=page]:text-on-inverse {stacked
				? 'w-full text-body-m'
				: ''}"
		>
			{item.label()}
		</a>
	{/each}
	{#if data.user}
		<form method="POST" action={href('/signout')} class={stacked ? 'w-full' : ''}>
			<button
				type="submit"
				class="flex min-h-11 items-center rounded-full px-4 text-body-s text-ink-2 hover:bg-tint {stacked
					? 'w-full text-body-m'
					: ''}"
			>
				{m.nav_signout()}
			</button>
		</form>
	{:else}
		<a
			href={href('/signin')}
			aria-current={isCurrent('/signin') ? 'page' : undefined}
			class="flex min-h-11 items-center rounded-full px-4 text-body-s text-ink no-underline hover:bg-tint aria-[current=page]:bg-inverse aria-[current=page]:text-on-inverse {stacked
				? 'w-full text-body-m'
				: ''}"
		>
			{m.nav_signin()}
		</a>
	{/if}
{/snippet}

<header
	class="relative mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-5 md:px-10 xl:px-20"
>
	<a href={href(data.user ? '/space' : '/')} class="text-heading-m text-ink no-underline">
		{m.site_name()}
	</a>

	<nav aria-label={m.nav_main()} class="hidden items-center gap-1 lg:flex">
		{@render links(false)}
		<span class="mx-2 h-5 w-px bg-line" aria-hidden="true"></span>
		{@render languages(false)}
	</nav>

	<button
		type="button"
		class="flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-line-strong px-4 text-label-s text-ink lg:hidden"
		aria-expanded={menuOpen}
		aria-controls="phone-menu"
		onclick={() => (menuOpen = !menuOpen)}
	>
		<svg
			viewBox="0 0 20 20"
			class="size-5"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			aria-hidden="true"
		>
			{#if menuOpen}
				<path d="M5 5l10 10M15 5L5 15" stroke-linecap="round" />
			{:else}
				<path d="M3 6h14M3 10h14M3 14h14" stroke-linecap="round" />
			{/if}
		</svg>
		{m.nav_menu()}
	</button>

	{#if menuOpen}
		<nav
			id="phone-menu"
			aria-label={m.nav_main()}
			class="absolute inset-x-3 top-full z-40 flex flex-col items-stretch gap-1 rounded-xl border border-line bg-surface p-3 shadow-raised lg:hidden"
		>
			{@render links(true)}
			<div class="mt-1 border-t border-line pt-1">{@render languages(true)}</div>
		</nav>
	{/if}
</header>

<div id="main" tabindex="-1" class="outline-none">
	{@render children()}
</div>

{#if !onLanding}
	<footer class="mx-auto flex max-w-[1440px] flex-wrap gap-6 px-5 pt-4 pb-10 md:px-10 xl:px-20">
		<a href={href('/privacy')} class="text-body-s text-ink-3">{m.nav_privacy()}</a>
		<a href={href('/terms')} class="text-body-s text-ink-3">{m.nav_terms()}</a>
	</footer>
{/if}
