<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import FilmUpload from '#lib/films/FilmUpload.svelte';
	import { formatBytes } from '#lib/films/format.js';
	import { input, secondaryButton } from '#lib/ui/styles.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const inboxProblems: Record<string, () => string> = {
		type: m.upload_problem_type,
		'too-large': m.upload_problem_large,
		title: m.upload_problem_title,
		empty: m.upload_problem_empty,
		arriving: m.admin_inbox_arriving,
		gone: m.admin_inbox_problem_gone
	};
	const defaultTitle = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[._]+/g, ' ');

	const date = (ms: number) =>
		new Intl.DateTimeFormat(getLocale() === 'en' ? 'en-GB' : getLocale(), {
			dateStyle: 'medium'
		}).format(new Date(ms));

	async function remove(id: string, title: string) {
		if (!confirm(m.admin_delete_confirm({ title }))) return;
		await fetch(`/films/${id}`, { method: 'DELETE' });
		await invalidateAll();
	}
</script>

<svelte:head><title>{m.admin_title()}</title></svelte:head>

<main class="mx-auto flex max-w-[1000px] flex-col gap-8 px-5 pt-4 pb-16 md:px-10">
	<div class="flex flex-col gap-3">
		<h1 class="m-0 text-display-l">{m.admin_title()}</h1>
		<p class="m-0 max-w-[40em] text-body-l text-ink-2">{m.admin_intro()}</p>
	</div>

	<section
		class="flex flex-col gap-4 rounded-xl border border-line bg-surface p-7"
		aria-labelledby="upload-title"
	>
		<h2 id="upload-title" class="m-0 text-heading-m">{m.admin_upload_title()}</h2>
		<p class="m-0 text-body-s text-ink-3">
			{m.admin_upload_hint({ max: formatBytes(data.maxBytes) })}
		</p>
		<FilmUpload
			scope="library"
			id="library"
			submitLabel={m.admin_upload_submit()}
			onDone={() => void invalidateAll()}
		/>
	</section>

	<section
		class="flex flex-col gap-4 rounded-xl border border-line bg-surface p-7"
		aria-labelledby="inbox-title"
	>
		<div class="flex flex-wrap items-baseline justify-between gap-3">
			<h2 id="inbox-title" class="m-0 text-heading-m">{m.admin_inbox_title()}</h2>
			<button
				type="button"
				class="text-label-s text-ink-accent underline underline-offset-2"
				onclick={() => void invalidateAll()}
			>
				{m.admin_inbox_refresh()}
			</button>
		</div>
		<p class="m-0 max-w-[40em] text-body-s text-ink-3">{m.admin_inbox_hint()}</p>
		{#if form && 'imported' in form && form.imported}
			<p class="m-0 text-body-s text-ink-success" role="status">
				{m.admin_inbox_added({ title: form.imported })}
			</p>
		{/if}
		{#if data.inbox.length}
			<ul class="m-0 flex list-none flex-col p-0">
				{#each data.inbox as item (item.name)}
					<li class="border-b border-line py-3">
						<form
							method="POST"
							action="?/import"
							class="flex flex-wrap items-end gap-3"
							use:enhance={() =>
								async ({ update }) => {
									await update({ reset: false });
								}}
						>
							<input type="hidden" name="name" value={item.name} />
							<div class="flex min-w-[14rem] flex-1 flex-col gap-1.5">
								<label for="inbox-{item.name}" class="text-body-s break-all text-ink-3">
									{m.admin_inbox_title_label({ name: item.name })} · {formatBytes(item.size)}
								</label>
								<input
									id="inbox-{item.name}"
									name="title"
									class={input}
									value={defaultTitle(item.name)}
									maxlength="120"
								/>
							</div>
							{#if item.arriving}
								<span class="text-body-s text-ink-3">{m.admin_inbox_arriving()}</span>
							{:else}
								<button type="submit" class={secondaryButton}>{m.admin_inbox_add()}</button>
							{/if}
						</form>
						{#if form && 'inboxProblem' in form && form.name === item.name}
							<p class="m-0 mt-2 text-body-s text-ink-error" role="alert">
								{(inboxProblems[form.inboxProblem] ?? m.upload_problem_incomplete)()}
							</p>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="m-0 text-body-m text-ink-2">{m.admin_inbox_empty()}</p>
		{/if}
	</section>

	<section
		class="flex flex-col gap-4 rounded-xl border border-line bg-surface p-7"
		aria-labelledby="library-title"
	>
		<div class="flex flex-wrap items-baseline justify-between gap-3">
			<h2 id="library-title" class="m-0 text-heading-m">{m.admin_library_title()}</h2>
			<span class="text-body-s text-ink-3">
				{m.admin_library_total({ count: data.films.length, size: formatBytes(data.total) })}
			</span>
		</div>
		{#if data.films.length}
			<ul class="m-0 flex list-none flex-col p-0">
				{#each data.films as film (film.id)}
					<li class="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
						<div class="flex min-w-0 flex-col">
							<span class="text-label-m break-words">{film.title}</span>
							<span class="text-body-s text-ink-3">
								{formatBytes(film.size)}, {date(film.createdAt)}
							</span>
						</div>
						<div class="flex gap-4">
							<a
								href={resolve('/films/[id]', { id: film.id })}
								class="text-label-s text-ink-accent"
								target="_blank"
								rel="noopener"
							>
								{m.admin_preview()}
							</a>
							<button
								type="button"
								class="text-label-s text-ink-error underline underline-offset-2"
								onclick={() => void remove(film.id, film.title)}
							>
								{m.plan_remove()}
							</button>
						</div>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="m-0 text-body-m text-ink-2">{m.admin_library_empty()}</p>
		{/if}
	</section>
</main>
