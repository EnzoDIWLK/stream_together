<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		id: string;
		label: string;
		hint?: string;
		error?: string | null;
		children: Snippet<[{ id: string; describedBy: string | undefined; invalid: boolean }]>;
	}

	let { id, label, hint, error = null, children }: Props = $props();
	const describedBy = $derived(
		[hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') ||
			undefined
	);
</script>

<div class="flex flex-col gap-2">
	<label for={id} class="text-sm font-semibold">{label}</label>
	{@render children({ id, describedBy, invalid: !!error })}
	{#if hint}
		<p id="{id}-hint" class="m-0 text-sm text-ink-3">{hint}</p>
	{/if}
	{#if error}
		<p id="{id}-error" class="m-0 text-sm text-ink-error">{error}</p>
	{/if}
</div>
