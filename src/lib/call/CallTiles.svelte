<script lang="ts">
	import type { CallSession } from './call-session.svelte';

	interface Props {
		call: CallSession;
		youLabel: string;
		partnerLabel: string;
		moveLabel: string;
		/** Floating over the film (draggable to a corner) or laid out in the page. */
		floating?: boolean;
	}

	let { call, youLabel, partnerLabel, moveLabel, floating = true }: Props = $props();

	type Corner = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
	let corner = $state<Corner>('top-right');
	let drag = $state<{ x: number; y: number } | null>(null);
	let box = $state<HTMLDivElement | null>(null);
	let localVideo = $state<HTMLVideoElement | null>(null);
	let remoteVideo = $state<HTMLVideoElement | null>(null);

	$effect(() => {
		if (localVideo) localVideo.srcObject = call.localStream;
	});
	$effect(() => {
		if (remoteVideo) remoteVideo.srcObject = call.remoteStream;
	});

	const position: Record<Corner, string> = {
		'top-right': 'top-3 right-3',
		'top-left': 'top-3 left-3',
		'bottom-right': 'bottom-20 right-3',
		'bottom-left': 'bottom-20 left-3'
	};

	function down(event: PointerEvent) {
		if (!floating) return;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		drag = { x: event.clientX, y: event.clientY };
	}

	function move(event: PointerEvent) {
		if (drag) drag = { x: event.clientX, y: event.clientY };
	}

	/** Drops the tiles in the corner nearest to where they were let go. */
	function up() {
		const parent = box?.parentElement?.getBoundingClientRect();
		if (drag && parent) {
			const left = drag.x < parent.left + parent.width / 2;
			const top = drag.y < parent.top + parent.height / 2;
			corner = `${top ? 'top' : 'bottom'}-${left ? 'left' : 'right'}`;
		}
		drag = null;
	}

	const clockwise: Record<Corner, Corner> = {
		'top-right': 'bottom-right',
		'bottom-right': 'bottom-left',
		'bottom-left': 'top-left',
		'top-left': 'top-right'
	};

	/** Keyboard users move the tiles round the corners with the arrow keys. */
	function key(event: KeyboardEvent) {
		const next: Record<string, Record<Corner, Corner>> = {
			ArrowLeft: {
				'top-right': 'top-left',
				'bottom-right': 'bottom-left',
				'top-left': 'top-left',
				'bottom-left': 'bottom-left'
			},
			ArrowRight: {
				'top-left': 'top-right',
				'bottom-left': 'bottom-right',
				'top-right': 'top-right',
				'bottom-right': 'bottom-right'
			},
			ArrowUp: {
				'bottom-left': 'top-left',
				'bottom-right': 'top-right',
				'top-left': 'top-left',
				'top-right': 'top-right'
			},
			ArrowDown: {
				'top-left': 'bottom-left',
				'top-right': 'bottom-right',
				'bottom-left': 'bottom-left',
				'bottom-right': 'bottom-right'
			}
		};
		const to = next[event.key]?.[corner];
		if (to) {
			event.preventDefault();
			corner = to;
		}
	}
</script>

{#if call.localStream || call.remoteStream}
	<div
		bind:this={box}
		role="presentation"
		class={floating
			? `absolute z-10 flex w-[clamp(96px,18%,180px)] touch-none flex-col gap-2 ${drag ? 'cursor-grabbing opacity-80' : 'cursor-grab'} ${position[corner]}`
			: 'flex flex-wrap gap-3'}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
	>
		{#if floating}
			<button
				type="button"
				class="flex size-8 items-center justify-center self-end rounded-full bg-black/55 text-white"
				aria-label={moveLabel}
				onclick={() => (corner = clockwise[corner])}
				onkeydown={key}
			>
				<svg
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path
						d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"
					/>
				</svg>
			</button>
		{/if}
		{#if call.remoteStream}
			<figure
				class="relative m-0 overflow-hidden rounded-xl border-2 border-[var(--linen-50)] bg-[var(--blush-300)] {floating
					? ''
					: 'w-48'}"
			>
				<video bind:this={remoteVideo} class="aspect-[4/3] w-full object-cover" autoplay playsinline
				></video>
				<figcaption class="absolute bottom-1 left-2 text-xs font-semibold text-white drop-shadow">
					{partnerLabel}
				</figcaption>
			</figure>
		{/if}
		{#if call.localStream}
			<figure
				class="relative m-0 overflow-hidden rounded-xl border-2 border-[var(--linen-50)] bg-[var(--sage-400)] {floating
					? ''
					: 'w-48'}"
			>
				<video
					bind:this={localVideo}
					class="aspect-[4/3] w-full -scale-x-100 object-cover"
					autoplay
					playsinline
					muted
				></video>
				<figcaption class="absolute bottom-1 left-2 text-xs font-semibold text-white drop-shadow">
					{youLabel}
				</figcaption>
			</figure>
		{/if}
	</div>
{/if}
