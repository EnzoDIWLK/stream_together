<script lang="ts">
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { formatBytes } from '#lib/films/format.js';
	import { liveSpaceUpdates } from '#lib/live.js';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import type { Film } from '#lib/server/films.js';
	import { card, secondaryButton } from '#lib/ui/styles.js';
	import type { PageProps } from './$types';

	/** Films on the server, to download before movie night. */
	let { data }: PageProps = $props();
	liveSpaceUpdates();

	const space = $derived(data.space);
	const date = (ms: number) =>
		new Intl.DateTimeFormat(getLocale() === 'en' ? 'en-GB' : getLocale(), {
			day: 'numeric',
			month: 'short'
		}).format(new Date(ms));

	function details(film: Film): string {
		const parts = [formatBytes(film.size)];
		if (film.coupleId !== null) {
			parts.push(
				film.uploadedBy === space.me.id
					? m.share_by_you()
					: m.share_by_partner({ name: space.partner?.name ?? '' })
			);
			if (film.expiresAt) parts.push(m.share_until({ date: date(film.expiresAt) }));
		}
		return parts.join(', ');
	}
</script>

<svelte:head><title>{m.nav_films()}</title></svelte:head>

{#snippet list(films: Film[], empty: string)}
	{#if films.length}
		<ul class="m-0 flex list-none flex-col p-0">
			{#each films as film (film.id)}
				<li class="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
					<div class="flex min-w-0 flex-col">
						<span class="text-body-m break-words">{film.title}</span>
						<span class="text-body-s text-ink-3">{details(film)}</span>
					</div>
					<a
						href="{resolve('/films/[id]', { id: film.id })}?download"
						download
						class="inline-flex min-h-11 shrink-0 items-center rounded-full bg-inverse px-5 text-label-s text-on-inverse no-underline"
						aria-label={m.film_download_label({ title: film.title })}
					>
						{m.film_download()}
					</a>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 text-body-m text-ink-2">{empty}</p>
	{/if}
{/snippet}

<main class="mx-auto flex max-w-[1100px] flex-col gap-8 px-5 pt-2 pb-16 md:px-10">
	<div class="flex flex-col items-start gap-4">
		<h1 class="m-0 text-display-l">{m.nav_films()}</h1>
		<p class="m-0 max-w-[42em] text-body-l text-ink-2">{m.films_intro()}</p>
		<a href={resolve(localizeHref('/room') as Path)} class={secondaryButton}>
			{m.films_open_room()}
		</a>
	</div>

	<section class={card} aria-labelledby="shared-title">
		<h2 id="shared-title" class="m-0 text-heading-m">
			{space.partner ? m.share_title({ name: space.partner.name }) : m.share_title_alone()}
		</h2>
		{@render list(data.shared, m.films_shared_empty())}
	</section>

	<section class={card} aria-labelledby="films-library-title">
		<h2 id="films-library-title" class="m-0 text-heading-m">{m.films_library()}</h2>
		{@render list(data.library, m.films_library_empty())}
	</section>
</main>
