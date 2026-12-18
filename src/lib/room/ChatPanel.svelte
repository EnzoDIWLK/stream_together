<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { RoomSession } from '#lib/sync/room-session.svelte.js';
	import { REACTIONS } from '../../../realtime/rooms';

	/** The room's text chat and the reaction buttons. */
	interface Props {
		session: RoomSession;
	}
	let { session }: Props = $props();

	let text = $state('');
	let list: HTMLOListElement | undefined = $state();
	const myId = $derived(session.me?.id ?? null);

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

<section
	class="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5"
	aria-labelledby="chat-title"
>
	<h2 id="chat-title" class="m-0 text-heading-m">{m.chat_title()}</h2>
	<div class="flex flex-wrap gap-1.5" role="group" aria-label={m.react_label()}>
		{#each REACTIONS as emoji (emoji)}
			<button
				type="button"
				class="grid size-11 place-items-center rounded-full border border-line bg-page text-xl hover:bg-tint"
				aria-label={m.react_send({ emoji })}
				disabled={session.status !== 'connected'}
				onclick={() => session.react(emoji)}
			>
				{emoji}
			</button>
		{/each}
	</div>
	<ol
		bind:this={list}
		class="m-0 flex max-h-64 min-h-16 list-none flex-col gap-2 overflow-y-auto p-0"
		aria-live="polite"
		aria-label={m.chat_title()}
	>
		{#each session.chat as line (line.id)}
			<li class="flex flex-col {line.from === myId ? 'items-end' : 'items-start'}">
				<span class="text-body-s text-ink-3">{line.from === myId ? m.call_you() : line.name}</span>
				<span
					class="max-w-[85%] rounded-lg px-3 py-2 text-body-m break-words {line.from === myId
						? 'bg-inverse text-on-inverse'
						: 'bg-tint text-ink'}"
				>
					{line.text}
				</span>
			</li>
		{:else}
			<li class="text-body-s text-ink-3">{m.chat_empty()}</li>
		{/each}
	</ol>
	<form class="flex gap-2" onsubmit={send}>
		<label for="chat-input" class="sr-only">{m.chat_label()}</label>
		<input
			id="chat-input"
			class="min-h-11 min-w-0 flex-1 rounded-md border border-line bg-page px-3 text-body-m focus-visible:border-[var(--color-border-focus)] focus-visible:outline-none"
			bind:value={text}
			maxlength="500"
			autocomplete="off"
			placeholder={m.chat_placeholder()}
		/>
		<button
			type="submit"
			class="min-h-11 rounded-full bg-inverse px-5 text-label-s text-on-inverse"
			disabled={session.status !== 'connected' || !text.trim()}
		>
			{m.chat_send()}
		</button>
	</form>
</section>
