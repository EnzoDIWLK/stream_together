<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { liveSpaceUpdates } from '#lib/live.js';
	import type { Review } from '#lib/server/together.js';
	import { input, secondaryButton } from '#lib/ui/styles.js';
	import Watchlist from '../Watchlist.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	liveSpaceUpdates();

	const space = $derived(data.space);
	const people = $derived([space.me, ...(space.partner ? [space.partner] : [])]);
	const names = $derived(Object.fromEntries(people.map((p) => [p.id, p.name])));
	const filmForm = $derived(form && 'film' in form ? (form.film ?? null) : null);
	const toWatch = $derived(data.films.filter((f) => !f.watchedAt));
	const watched = $derived(data.films.filter((f) => f.watchedAt));
	const reviewOf = (filmId: string, userId: string): Review | undefined =>
		data.reviews.find((r) => r.filmId === filmId && r.userId === userId);
	const date = (ms: number) =>
		new Intl.DateTimeFormat(getLocale() === 'en' ? 'en-GB' : getLocale(), {
			dateStyle: 'medium'
		}).format(new Date(ms));
	const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
</script>

<svelte:head><title>{m.films_title()}</title></svelte:head>

<main class="mx-auto flex max-w-[1100px] flex-col gap-8 px-5 pt-2 pb-16 md:px-10">
	<h1 class="m-0 text-display-l">{m.films_title()}</h1>

	<div class="grid items-start gap-6 lg:grid-cols-[2fr_3fr]">
		<Watchlist
			films={toWatch}
			title={m.films_to_watch()}
			meId={space.me.id}
			{names}
			values={filmForm}
			problem={!!filmForm}
		/>

		<section
			class="flex flex-col gap-4 rounded-xl border border-line bg-surface p-7"
			aria-labelledby="history-title"
		>
			<h2 id="history-title" class="m-0 text-heading-m">{m.history_title()}</h2>
			{#if watched.length}
				<ul class="m-0 flex list-none flex-col gap-5 p-0">
					{#each watched as film (film.id)}
						{const mine = $derived(reviewOf(film.id, space.me.id))}
						<li class="flex flex-col gap-2 border-b border-line pb-5">
							<div class="flex flex-wrap items-baseline justify-between gap-2">
								<span class="text-label-m">{film.title}</span>
								<span class="text-body-s text-ink-3">
									{m.history_watched_on({ date: date(film.watchedAt ?? 0) })}
								</span>
							</div>
							{#each people as person (person.id)}
								{const r = $derived(reviewOf(film.id, person.id))}
								{#if r && (r.rating || r.note)}
									<div class="flex flex-col gap-0.5">
										<span class="text-body-s text-ink-2">
											<strong class="font-semibold text-ink">
												{person.id === space.me.id ? m.call_you() : person.name}
											</strong>
											{#if r.rating}
												<span class="text-ink-accent" aria-label={m.review_stars({ n: r.rating })}>
													{stars(r.rating)}
												</span>
											{/if}
										</span>
										{#if r.note}<p class="m-0 text-body-m whitespace-pre-line text-ink-2">
												{r.note}
											</p>{/if}
									</div>
								{/if}
							{/each}
							<details class="group" open={form && 'reviewSaved' in form ? false : undefined}>
								<summary
									class="cursor-pointer text-label-s text-ink-accent underline underline-offset-2"
								>
									{mine ? m.review_edit() : m.review_add()}
								</summary>
								<form
									method="POST"
									action="?/review"
									{@attach enhance(
										() =>
											({ update }) =>
												update({ reset: false })
									)}
									class="flex flex-col gap-3 pt-3"
								>
									<input type="hidden" name="id" value={film.id} />
									<fieldset class="m-0 flex flex-wrap items-center gap-1 border-0 p-0">
										<legend class="pb-1 text-label-s">{m.review_rating()}</legend>
										{#each [1, 2, 3, 4, 5] as n (n)}
											<label class="cursor-pointer">
												<input
													type="radio"
													name="rating"
													value={n}
													checked={mine?.rating === n}
													class="peer sr-only"
												/>
												<span
													class="grid size-10 place-items-center rounded-full text-xl text-ink-3 peer-checked:bg-inverse peer-checked:text-on-inverse peer-focus-visible:outline-3 peer-focus-visible:outline-[var(--color-border-focus)]"
													aria-hidden="true"
												>
													{n}★
												</span>
												<span class="sr-only">{m.review_stars({ n })}</span>
											</label>
										{/each}
									</fieldset>
									<label for="note-{film.id}" class="text-label-s">{m.review_note()}</label>
									<textarea
										id="note-{film.id}"
										name="note"
										rows="3"
										maxlength="1000"
										class="{input} min-h-24"
										placeholder={m.review_note_placeholder()}>{mine?.note ?? ''}</textarea
									>
									<button type="submit" class="{secondaryButton} self-start">
										{m.review_save()}
									</button>
								</form>
							</details>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="m-0 text-body-m text-ink-2">{m.history_empty()}</p>
			{/if}
		</section>
	</div>
</main>
