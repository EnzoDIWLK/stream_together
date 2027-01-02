<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { RoomSession } from '#lib/sync/room-session.svelte.js';
	import { REACTIONS } from '../../../realtime/rooms';

	/**
	 * The room's text chat and the reaction buttons: a card under the player, or, in full
	 * screen, a dark column beside the film like a live stream's chat.
	 */
	interface Props {
		session: RoomSession;
		variant?: 'card' | 'sidebar';
		/** Sidebar only: hides the chat. */
		onClose?: () => void;
	}
	let { session, variant = 'card', onClose }: Props = $props();

	let text = $state('');
	let list: HTMLOListElement | undefined = $state();
	const myId = $derived(session.me?.id ?? null);
	const side = $derived(variant === 'sidebar');

	function send(event: SubmitEvent) {
		event.preventDefault();
		session.sendChat(text);
		text = '';
	}

	// Keep the newest line in view.
	$effect(() => {
		void session.chat.length;
		list?.scrollTo({ top: list.scrollHeight });
	});
</script>

{#snippet reactions()}
	<div class="flex flex-wrap gap-1.5" role="group" aria-label={m.react_label()}>
		{#each REACTIONS as emoji (emoji)}
			<button
				type="button"
				class="grid size-11 place-items-center rounded-full text-xl {side
					? 'border border-[var(--color-border-on-band)] hover:bg-white/10'
					: 'border border-line bg-page hover:bg-tint'}"
				aria-label={m.react_send({ emoji })}
				disabled={session.status !== 'connected'}
				onclick={() => session.react(emoji)}
			>
				{emoji}
			</button>
		{/each}
	</div>
{/snippet}

<section
	class="flex flex-col gap-3 {side
		? 'h-full w-full border-l border-[var(--color-border-on-band)] bg-band-raised p-4 text-on-band'
		: 'rounded-xl border border-line bg-surface p-5'}"
	aria-labelledby="chat-title"
>
	<div class="flex items-center justify-between gap-3">
		<h2 id="chat-title" class="m-0 {side ? 'text-label-m' : 'text-heading-m'}">
			{m.chat_title()}
		</h2>
		{#if side && onClose}
			<button
				type="button"
				class="flex size-11 items-center justify-center rounded-full text-on-band hover:bg-white/10"
				aria-label={m.chat_hide()}
				onclick={onClose}
			>
				<svg
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					aria-hidden="true"
				>
					<path d="M6 6l12 12M18 6 6 18" />
				</svg>
			</button>
		{/if}
	</div>
	{#if !side}
		{@render reactions()}
	{/if}
	<ol
		bind:this={list}
		class="m-0 flex list-none flex-col gap-2 overflow-y-auto p-0 {side
			? 'min-h-0 flex-1'
			: 'max-h-64 min-h-16'}"
		aria-live="polite"
		aria-label={m.chat_title()}
	>
		{#each session.chat as line (line.id)}
			{#if side}
				<li class="text-body-s break-words">
					<strong class="font-semibold">
						{line.from === myId ? m.call_you() : line.name}
					</strong><span class="text-on-band-muted">:</span>
					{line.text}
				</li>
			{:else}
				<li class="flex flex-col {line.from === myId ? 'items-end' : 'items-start'}">
					<span class="text-body-s text-ink-3">
						{line.from === myId ? m.call_you() : line.name}
					</span>
					<span
						class="max-w-[85%] rounded-lg px-3 py-2 text-body-m break-words {line.from === myId
							? 'bg-inverse text-on-inverse'
							: 'bg-tint text-ink'}"
					>
						{line.text}
					</span>
				</li>
			{/if}
		{:else}
			<li class="text-body-s {side ? 'text-on-band-muted' : 'text-ink-3'}">{m.chat_empty()}</li>
		{/each}
	</ol>
	{#if side}
		{@render reactions()}
	{/if}
	<form class="flex gap-2" onsubmit={send}>
		<label for="chat-input" class="sr-only">{m.chat_label()}</label>
		<input
			id="chat-input"
			class="min-h-11 min-w-0 flex-1 rounded-md border px-3 text-body-m focus-visible:border-[var(--color-border-focus)] focus-visible:outline-none {side
				? 'border-[var(--color-border-on-band)] bg-black/25 text-on-band placeholder:text-on-band-muted'
				: 'border-line bg-page'}"
			bind:value={text}
			maxlength="500"
			autocomplete="off"
			placeholder={m.chat_placeholder()}
		/>
		<button
			type="submit"
			class="min-h-11 rounded-full px-5 text-label-s {side
				? 'bg-[var(--color-text-on-band)] text-[var(--color-bg-band)]'
				: 'bg-inverse text-on-inverse'}"
			disabled={session.status !== 'connected' || !text.trim()}
		>
			{m.chat_send()}
		</button>
	</form>
</section>
