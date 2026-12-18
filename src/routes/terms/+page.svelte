<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	const points = [m.terms_1, m.terms_2, m.terms_3, m.terms_4, m.terms_5, m.terms_6];
</script>

<svelte:head><title>{m.terms_title()}</title></svelte:head>

<main class="mx-auto flex max-w-[760px] flex-col gap-8 px-5 pt-6 pb-20">
	<div class="flex flex-col gap-4">
		<h1 class="m-0 text-display-l">{m.terms_title()}</h1>
		<p class="m-0 text-body-l text-ink-2">{m.terms_intro()}</p>
		<p class="m-0 text-body-s text-ink-3">{m.privacy_updated()}</p>
	</div>
	<ol class="m-0 flex flex-col gap-4 pl-6 text-body-m text-ink-2 marker:text-ink-3">
		{#each points as point, i (i)}
			<li>{point()}</li>
		{/each}
	</ol>
</main>
