<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { RoomSession } from '#lib/sync/room-session.svelte.js';
	import type { Reaction } from '../../../realtime/server';

	/**
	 * Over the film: reactions that float up, the newest chat lines for a few seconds, and the
	 * "Ready?" countdown before playback starts.
	 */
	interface Props {
		session: RoomSession;
		/** Off when the chat is already shown beside the film. */
		showChat?: boolean;
	}
	let { session, showChat = true }: Props = $props();

	interface Floating {
		id: number;
		emoji: Reaction;
		left: number;
	}
	let floating = $state<Floating[]>([]);
	let nextId = 0;
	let shared = $state(0);

	onMount(() => {
		session.onReact = (emoji) => {
			const item = { id: nextId++, emoji, left: 8 + Math.random() * 30 };
			floating = [...floating, item].slice(-24);
			setTimeout(() => (floating = floating.filter((f) => f.id !== item.id)), 3_200);
		};
		const id = setInterval(() => (shared = session.sharedNow()), 200);
		return () => {
			session.onReact = null;
			clearInterval(id);
		};
	});

	/** Chat lines sent in the last 6 seconds (server time), newest last. */
	const recent = $derived(
		session.chat.filter((l) => shared - l.at < 6_000 && shared >= l.at - 1_000).slice(-3)
	);
	const countdown = $derived.by(() => {
		const a = session.anchor;
		if (!a || !a.playing || a.reason !== 'countdown' || shared >= a.at) return null;
		return Math.max(1, Math.ceil((a.at - shared) / 1000));
	});
</script>

<div class="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden="true">
	{#each floating as f (f.id)}
		<span class="lamp-float absolute bottom-6 text-4xl" style:right="{f.left}%">{f.emoji}</span>
	{/each}
	<div class="absolute bottom-14 left-3 flex max-w-[70%] flex-col items-start gap-1.5">
		{#each showChat ? recent : [] as line (line.id)}
			<span class="lamp-fade rounded-lg bg-black/65 px-3 py-1.5 text-body-s text-white">
				<strong class="font-semibold">{line.name}</strong>
				{line.text}
			</span>
		{/each}
	</div>
</div>

{#if countdown !== null}
	<div class="absolute inset-0 z-20 grid place-items-center bg-black/45" role="status">
		<div class="flex flex-col items-center gap-2 text-white">
			<span class="text-heading-m">{m.ready_title()}</span>
			<span class="font-display text-[clamp(72px,14vw,140px)] leading-none tabular-nums">
				{countdown}
			</span>
		</div>
	</div>
{/if}

<style>
	.lamp-float {
		animation: lamp-float 3.2s ease-out forwards;
	}
	.lamp-fade {
		animation: lamp-fade 6s ease-out forwards;
	}
	@keyframes lamp-float {
		0% {
			transform: translateY(0) scale(0.8);
			opacity: 0;
		}
		10% {
			opacity: 1;
			transform: translateY(-10px) scale(1.1);
		}
		100% {
			transform: translateY(-220px) scale(1);
			opacity: 0;
		}
	}
	@keyframes lamp-fade {
		0%,
		80% {
			opacity: 1;
		}
		100% {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.lamp-float {
			animation: lamp-fade 3.2s linear forwards;
		}
	}
</style>
