<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import type { Film } from '#lib/server/together.js';
	import { card, input, secondaryButton } from '#lib/ui/styles.js';

	interface Props {
		films: Film[];
		names: Record<string, string>;
		values: { title: string } | null;
		problem: boolean;
	}
	let { films, names, values, problem }: Props = $props();
</script>

<section class={card} aria-labelledby="films-title">
	<h2 id="films-title" class="m-0 font-display text-3xl font-normal">{m.films_title()}</h2>

	{#if films.length}
		<ul class="m-0 flex list-none flex-col p-0">
			{#each films as film (film.id)}
				<li class="flex items-center gap-3 border-t border-line py-3 first:border-t-0 first:pt-0">
					<form method="POST" action="?/watched" use:enhance>
						<input type="hidden" name="id" value={film.id} />
						<input type="hidden" name="watched" value={film.watchedAt ? 'no' : 'yes'} />
						<button
							type="submit"
							class="grid size-7 place-items-center rounded-full border-[1.5px] {film.watchedAt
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
									class="size-4"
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
					<div class="flex min-w-0 flex-1 flex-col">
						<span
							class="break-words {film.watchedAt ? 'text-ink-3 line-through' : 'font-semibold'}"
						>
							{film.title}
						</span>
						{#if film.addedBy && names[film.addedBy]}
							<span class="text-sm text-ink-3">
								{film.watchedAt
									? m.film_watched()
									: m.film_added_by({ name: names[film.addedBy] ?? '' })}
							</span>
						{/if}
					</div>
					<form method="POST" action="?/removeFilm" use:enhance>
						<input type="hidden" name="id" value={film.id} />
						<button
							type="submit"
							class="rounded-full px-3 py-2 text-sm text-ink-2 underline underline-offset-4 hover:text-ink"
							aria-label={m.film_remove_label({ title: film.title })}
						>
							{m.plan_remove()}
						</button>
					</form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 text-ink-2">{m.films_empty()}</p>
	{/if}

	<form
		method="POST"
		action="?/addFilm"
		use:enhance
		class="flex flex-col gap-2 border-t border-line pt-5"
		novalidate
	>
		<label for="film-title" class="text-sm font-semibold">{m.film_add_label()}</label>
		<div class="flex flex-wrap gap-3">
			<input
				id="film-title"
				name="title"
				class="{input} min-w-0 flex-[1_1_220px]"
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
			<p id="film-error" class="m-0 text-sm text-ink-error" role="alert">
				{m.film_problem_title()}
			</p>
		{/if}
	</form>
</section>
