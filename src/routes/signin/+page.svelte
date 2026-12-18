<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import Field from '#lib/ui/Field.svelte';
	import { card, input, primaryButton } from '#lib/ui/styles.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const error = $derived(
		form?.error === 'limited'
			? m.error_signin_limited()
			: form?.error === 'failed'
				? m.error_signin_failed()
				: null
	);
	const signupHref = $derived(
		resolve(localizeHref(data.invite ? `/signup?invite=${data.invite}` : '/signup') as Path)
	);
</script>

<svelte:head><title>{m.signin_title()}</title></svelte:head>

<main class="mx-auto flex max-w-xl flex-col gap-8 px-5 pt-6 pb-24 sm:px-10">
	<h1 class="font-display text-[clamp(36px,5vw,52px)] leading-tight font-normal">
		{m.signin_title()}
	</h1>

	<form method="POST" class={card} use:enhance novalidate>
		{#if data.invite}<input type="hidden" name="invite" value={data.invite} />{/if}
		{#if data.next}<input type="hidden" name="next" value={data.next} />{/if}
		{#if error}
			<p class="m-0 rounded-xl bg-tint px-4 py-3 text-ink-error" role="alert">{error}</p>
		{/if}
		<Field id="email" label={m.form_email()}>
			{#snippet children({ id })}
				<input
					{id}
					name="email"
					type="email"
					class={input}
					value={form?.email ?? ''}
					autocomplete="email"
					required
				/>
			{/snippet}
		</Field>
		<Field id="password" label={m.form_password()}>
			{#snippet children({ id })}
				<input
					{id}
					name="password"
					type="password"
					class={input}
					autocomplete="current-password"
					required
				/>
			{/snippet}
		</Field>
		<button type="submit" class="{primaryButton} self-start">{m.signin_submit()}</button>
	</form>

	<a href={signupHref} class="text-ink-accent">{m.signin_no_account()}</a>
</main>
