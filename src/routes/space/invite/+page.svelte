<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
	import { card, input, primaryButton, secondaryButton } from '#lib/ui/styles.js';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let copied = $state(false);

	const link = $derived(
		form?.link
			? { link: form.link, qr: form.qr ?? '', expiresAt: form.expiresAt ?? Date.now() }
			: null
	);
	const expires = $derived(
		link
			? new Intl.DateTimeFormat(getLocale(), { dateStyle: 'long' }).format(new Date(link.expiresAt))
			: ''
	);

	async function copy() {
		if (!link) return;
		try {
			await navigator.clipboard.writeText(link.link);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}
</script>

<svelte:head><title>{m.invite_title()}</title></svelte:head>

<main class="mx-auto flex max-w-xl flex-col gap-8 px-5 pt-6 pb-24 sm:px-10">
	<div class="flex flex-col gap-3">
		<h1 class="font-display text-[clamp(36px,5vw,52px)] leading-tight font-normal">
			{m.invite_title()}
		</h1>
		<p class="text-lg text-ink-2">{m.invite_intro()}</p>
	</div>

	<div class={card}>
		{#if link}
			<label for="invite-link" class="text-sm font-semibold">{m.invite_title()}</label>
			<input
				id="invite-link"
				class={input}
				value={link.link}
				readonly
				onfocus={(e) => e.currentTarget.select()}
			/>
			<p class="m-0 text-sm text-ink-3">{m.invite_expires({ date: expires })}</p>
			<div class="flex flex-wrap gap-3">
				<button type="button" class={primaryButton} onclick={copy} aria-live="polite">
					{copied ? m.invite_copied() : m.invite_copy()}
				</button>
			</div>
			<p class="m-0 pt-2 text-sm text-ink-2">{m.invite_qr()}</p>
			<div class="w-48 rounded-xl bg-white p-2" role="img" aria-label={m.invite_qr()}>
				<!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG generated on our server from our own link -->
				{@html link.qr}
			</div>
		{/if}
		<form method="POST" use:enhance>
			<button type="submit" class={link ? secondaryButton : primaryButton}>
				{m.invite_create()}
			</button>
		</form>
	</div>

	<a href={resolve(localizeHref('/space') as Path)} class="text-ink-accent">{m.invite_back()}</a>
</main>
