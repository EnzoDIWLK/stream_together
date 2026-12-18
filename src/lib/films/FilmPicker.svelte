<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { Film } from '#lib/server/films.js';
	import FilmUpload from './FilmUpload.svelte';
	import { formatBytes } from './format';

	/**
	 * Films on the server, for a private room: the library, and films the two of you shared
	 * with each other (with the form to send one).
	 */
	interface Props {
		library: Film[];
		shared: Film[];
		usage: number;
		quota: number;
		myId: string | null;
		partnerName: string | null;
		onPick: (film: Film) => void;
	}
	let { library, shared, usage, quota, myId, partnerName, onPick }: Props = $props();

	const date = (ms: number) =>
		new Intl.DateTimeFormat(getLocale() === 'en' ? 'en-GB' : getLocale(), {
			day: 'numeric',
			month: 'short'
		}).format(new Date(ms));

	async function remove(film: Film) {
		if (!confirm(m.share_delete_confirm({ title: film.title }))) return;
		await fetch(`/films/${film.id}`, { method: 'DELETE' });
		await invalidateAll();
	}
</script>

{#if library.length}
	<div class="flex flex-col gap-2">
		<h3 class="m-0 text-label-m">{m.library_title()}</h3>
		<ul class="m-0 flex list-none flex-col p-0">
			{#each library as film (film.id)}
				<li class="flex items-center justify-between gap-3 border-b border-line py-2.5">
					<span class="min-w-0 text-body-m break-words">{film.title}</span>
					<button
						type="button"
						class="min-h-11 shrink-0 rounded-full bg-inverse px-5 text-label-s text-on-inverse"
						aria-label={m.film_watch_label({ title: film.title })}
						onclick={() => onPick(film)}
					>
						{m.film_watch()}
					</button>
				</li>
			{/each}
		</ul>
	</div>
{/if}

<div class="flex flex-col gap-3 rounded-lg bg-tint p-5">
	<h3 class="m-0 text-label-m">
		{partnerName ? m.share_title({ name: partnerName }) : m.share_title_alone()}
	</h3>
	{#if shared.length}
		<ul class="m-0 flex list-none flex-col p-0">
			{#each shared as film (film.id)}
				<li class="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2.5">
					<div class="flex min-w-0 flex-col">
						<span class="text-body-m break-words">{film.title}</span>
						<span class="text-body-s text-on-tint">
							{film.uploadedBy === myId
								? m.share_by_you()
								: m.share_by_partner({ name: partnerName ?? '' })},
							{m.share_until({ date: date(film.expiresAt ?? film.createdAt) })}
						</span>
					</div>
					<div class="flex items-center gap-3">
						<button
							type="button"
							class="text-label-s text-ink underline underline-offset-2"
							onclick={() => void remove(film)}
							aria-label={m.film_remove_label({ title: film.title })}
						>
							{m.plan_remove()}
						</button>
						<button
							type="button"
							class="min-h-11 rounded-full bg-inverse px-5 text-label-s text-on-inverse"
							aria-label={m.film_watch_label({ title: film.title })}
							onclick={() => onPick(film)}
						>
							{m.film_watch()}
						</button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
	<p class="m-0 text-body-s text-on-tint">
		{m.share_hint({ used: formatBytes(usage), quota: formatBytes(quota) })}
	</p>
	<FilmUpload
		scope="space"
		id="share"
		submitLabel={partnerName ? m.share_submit({ name: partnerName }) : m.share_submit_alone()}
		onDone={() => void invalidateAll()}
	/>
</div>
