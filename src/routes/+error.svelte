<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
</script>

<svelte:head><title>{page.status}</title></svelte:head>

<main class="mx-auto flex max-w-xl flex-col gap-6 px-5 pt-10 pb-24 sm:px-10">
	<h1 class="font-display text-5xl font-normal">{page.status}</h1>
	<p class="text-body-l text-ink-2">{page.error?.message}</p>
	<a href={resolve(localizeHref('/space') as Path)} class="text-ink-accent">{m.invite_back()}</a>
</main>
