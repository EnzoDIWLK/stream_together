<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { card, primaryButton, secondaryButton } from '#lib/ui/styles.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const problemText = {
		'not-found': m.join_not_found,
		expired: m.join_expired,
		used: m.join_used,
		full: m.join_full,
		'own-invite': m.join_own_invite,
		'already-paired': m.join_already_paired
	};
	const problem = $derived(form?.problem ?? data.problem);
	const name = $derived(data.inviterName ?? '');
	const href = (path: string) => resolve(localizeHref(path) as Path);
</script>

<svelte:head><title>{name ? m.join_title({ name }) : m.site_name()}</title></svelte:head>

<main class="mx-auto flex max-w-xl flex-col gap-8 px-5 pt-6 pb-24 sm:px-10">
	{#if problem}
		<h1 class="font-display text-[clamp(36px,5vw,52px)] leading-tight font-normal">
			{m.join_problem_title()}
		</h1>
		<p class="m-0 rounded-2xl bg-tint px-6 py-5 text-lg" role="alert">{problemText[problem]()}</p>
		{#if data.signedIn}
			<a href={href('/space')} class="text-ink-accent">{m.invite_back()}</a>
		{:else}
			<a href={href('/')} class="text-ink-accent">{m.join_back_home()}</a>
		{/if}
	{:else}
		<div class="flex flex-col gap-3">
			<h1 class="font-display text-[clamp(36px,5vw,52px)] leading-tight font-normal">
				{m.join_title({ name })}
			</h1>
			<p class="text-lg text-ink-2">{m.join_intro({ name })}</p>
		</div>
		<div class={card}>
			{#if data.signedIn}
				<form method="POST" use:enhance>
					<button type="submit" class={primaryButton}>{m.join_submit({ name })}</button>
				</form>
			{:else}
				<div class="flex flex-wrap gap-3">
					<a href={href(`/signup?invite=${data.code}`)} class={primaryButton}>
						{m.join_create_account()}
					</a>
					<a href={href(`/signin?invite=${data.code}`)} class={secondaryButton}>
						{m.join_have_account()}
					</a>
				</div>
			{/if}
		</div>
	{/if}
</main>
