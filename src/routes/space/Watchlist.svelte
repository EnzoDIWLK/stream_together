<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import type { Film } from '#lib/server/together.js';
	import { cardLink, input, secondaryButton } from '#lib/ui/styles.js';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { localizeHref } from '#lib/paraglide/runtime.js';

	/** Figma "Watch list" card. */
	interface Props {
		films: Film[];
		/** Films in the whole list (to watch and watched), for the "See all" link. */
		total?: number;
		title?: string;
		meId: string;
		names: Record<string, string>;
		values: { title: string } | null;
		problem: boolean;
	}
	let { films, total = 0, title, meId, names, values, problem }: Props = $props();

	const status = (film: Film) =>
		film.watchedAt
			? m.film_watched()
			: film.addedBy === meId
				? m.film_you_picked()
				: film.addedBy && names[film.addedBy]
					? m.film_they_picked({ name: names[film.addedBy] ?? '' })
					: '';
</script>

<section
	class="flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-7"
	aria-labelledby="films-title"
>
	<div class="flex items-center justify-between gap-3">
		<h2 id="films-title" class="m-0 text-heading-m text-ink">{title ?? m.films_title()}</h2>
		{#if total}
			<a href={resolve(localizeHref('/space/watchlist') as Path)} class={cardLink}>
				{m.films_see_all({ count: total })}
			</a>
		{/if}
	</div>

	{#if films.length}
		<ul class="m-0 flex list-none flex-col gap-3.5 p-0">
			{#each films as film (film.id)}
				<li class="flex items-start gap-3 border-b border-line pb-3">
					<form method="POST" action="?/watched" {@attach enhance()}>
						<input type="hidden" name="id" value={film.id} />
						<input type="hidden" name="watched" value={film.watchedAt ? 'no' : 'yes'} />
						<button
							type="submit"
							class="grid size-6 place-items-center rounded-full border-[1.5px] {film.watchedAt
								? 'border-transparent bg-inverse text-on-inverse'
								: 'border-line-strong'}"
							aria-pressed={!!film.watchedAt}
							aria-label={film.watchedAt
								? m.film_mark_unwatched({ title: film.title })
								: m.film_mark_watched({ title: film.title })}
						>
							{#if film.watchedAt}
								<svg
									viewBox="0 0 24 24"
									class="size-3.5"
									fill="none"
									stroke="currentColor"
									stroke-width="3"
									aria-hidden="true"
								>
									<path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round" />
								</svg>
							{/if}
						</button>
					</form>
					<span
						class="min-w-0 flex-1 break-words {film.watchedAt
							? 'text-body-m text-ink-3 line-through'
							: 'text-label-m text-ink'}"
					>
						{film.title}
					</span>
					<div class="flex shrink-0 flex-col items-end">
						<span class="text-body-s {film.watchedAt ? 'text-ink-3' : 'text-ink-success'}">
							{status(film)}
						</span>
						<form method="POST" action="?/removeFilm" {@attach enhance()}>
							<input type="hidden" name="id" value={film.id} />
							<button
								type="submit"
								class="min-h-8 text-body-s text-ink-3 underline underline-offset-2 hover:text-ink"
								aria-label={m.film_remove_label({ title: film.title })}
							>
								{m.plan_remove()}
							</button>
						</form>
					</div>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 text-body-m text-ink-2">{m.films_empty()}</p>
	{/if}

	<form
		method="POST"
		action="?/addFilm"
		{@attach enhance()}
		class="mt-auto flex flex-col gap-2 pt-1"
		novalidate
	>
		<label for="film-title" class="text-label-s">{m.film_add_label()}</label>
		<div class="flex flex-wrap gap-2.5">
			<input
				id="film-title"
				name="title"
				class="{input} min-w-0 flex-[1_1_160px]"
				maxlength="80"
				required
				value={values?.title ?? ''}
				placeholder={m.film_add_placeholder()}
				aria-invalid={problem}
				aria-describedby={problem ? 'film-error' : undefined}
			/>
			<button type="submit" class={secondaryButton}>{m.film_add()}</button>
		</div>
		{#if problem}
			<p id="film-error" class="m-0 text-body-s text-ink-error" role="alert">
				{m.film_problem_title()}
			</p>
		{/if}
	</form>
</section>
