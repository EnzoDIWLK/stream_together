<script lang="ts">
	import type { CallSession } from './call-session.svelte';
	import { applyLevel, type RoomSound } from '#lib/room/sound.svelte.js';

	interface Props {
		call: CallSession;
		youLabel: string;
		/** Names of the other people, by id, for the captions. */
		names: Record<string, string>;
		moveLabel: string;
		/** Floating over the film (draggable to a corner) or laid out in the page. */
		floating?: boolean;
		/** This person's sound settings: how loud the others' voices are. */
		sound?: RoomSound;
		/** "Just us": the others fill the space, your own picture sits small in a corner. */
		stage?: boolean;
	}

	let { call, youLabel, names, moveLabel, floating = true, sound, stage = false }: Props = $props();

	/** Keeps a voice at the chosen level; runs again whenever the level changes. */
	const voiceLevel = (el: HTMLVideoElement) => {
		if (sound) applyLevel(el, sound.voice, sound.voiceMuted);
	};

	/** Plays a camera stream in a <video> as soon as it is on the page. */
	/**
	 * Plays another person's camera and voice. Started from code rather than `autoplay`: if the
	 * browser refuses sound before a click (after a reload, say), it starts at the next click or key.
	 */
	const playStream = (stream: MediaStream) => (el: HTMLVideoElement) => {
		el.srcObject = stream;
		const retry = () => void el.play().catch(() => undefined);
		el.play().catch(() => {
			window.addEventListener('pointerdown', retry, { once: true });
			window.addEventListener('keydown', retry, { once: true });
		});
		return () => {
			window.removeEventListener('pointerdown', retry);
			window.removeEventListener('keydown', retry);
		};
	};
	const remotes = $derived(Object.entries(call.remoteStreams));

	type Corner = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
	const MARGIN = 12;

	let corner = $state<Corner>('top-right');
	let box = $state<HTMLDivElement | null>(null);
	let localVideo = $state<HTMLVideoElement | null>(null);
	/** Size of the area the tiles move in, and of the tiles themselves. */
	let area = $state({ w: 0, h: 0 });
	let size = $state({ w: 0, h: 0 });
	/** While dragging: where the tiles are, following the pointer. */
	let dragPos = $state<{ x: number; y: number } | null>(null);
	let grab = { dx: 0, dy: 0 };

	$effect(() => {
		if (localVideo) localVideo.srcObject = call.localStream;
	});

	// Track the film area and the tile sizes, so corners stay right when the window or
	// full screen changes the size.
	$effect(() => {
		const tiles = box;
		const parent = tiles?.parentElement;
		if (!tiles || !parent || !floating) return;
		const observer = new ResizeObserver(() => {
			area = { w: parent.clientWidth, h: parent.clientHeight };
			size = { w: tiles.offsetWidth, h: tiles.offsetHeight };
		});
		observer.observe(parent);
		observer.observe(tiles);
		return () => observer.disconnect();
	});

	function cornerPos(c: Corner) {
		return {
			x: c.endsWith('left') ? MARGIN : Math.max(MARGIN, area.w - size.w - MARGIN),
			y: c.startsWith('top') ? MARGIN : Math.max(MARGIN, area.h - size.h - MARGIN)
		};
	}

	const pos = $derived(dragPos ?? cornerPos(corner));

	function down(event: PointerEvent) {
		if (!floating || (event.target as HTMLElement).closest('button')) return;
		box?.setPointerCapture(event.pointerId);
		grab = { dx: event.clientX - pos.x, dy: event.clientY - pos.y };
		dragPos = { ...pos };
	}

	function move(event: PointerEvent) {
		if (!dragPos) return;
		const clamp = (v: number, max: number) => Math.min(Math.max(0, v), Math.max(0, max));
		dragPos = {
			x: clamp(event.clientX - grab.dx, area.w - size.w),
			y: clamp(event.clientY - grab.dy, area.h - size.h)
		};
	}

	/** Glides to the corner nearest to where the tiles were let go. */
	function up() {
		if (!dragPos) return;
		const left = dragPos.x + size.w / 2 < area.w / 2;
		const top = dragPos.y + size.h / 2 < area.h / 2;
		corner = `${top ? 'top' : 'bottom'}-${left ? 'left' : 'right'}`;
		dragPos = null;
	}

	const clockwise: Record<Corner, Corner> = {
		'top-right': 'bottom-right',
		'bottom-right': 'bottom-left',
		'bottom-left': 'top-left',
		'top-left': 'top-right'
	};

	/** Keyboard users move the tiles round the corners with the arrow keys. */
	function key(event: KeyboardEvent) {
		const [v, h] = corner.split('-') as ['top' | 'bottom', 'left' | 'right'];
		const to: Partial<Record<string, Corner>> = {
			ArrowLeft: `${v}-left`,
			ArrowRight: `${v}-right`,
			ArrowUp: `top-${h}`,
			ArrowDown: `bottom-${h}`
		};
		const next = to[event.key];
		if (next) {
			event.preventDefault();
			corner = next;
		}
	}
</script>

{#if call.localStream || remotes.length}
	<div
		bind:this={box}
		role="presentation"
		class={floating
			? `absolute top-0 left-0 z-10 flex w-[clamp(96px,18%,200px)] touch-none flex-col gap-2 select-none ${
					dragPos
						? 'cursor-grabbing'
						: 'cursor-grab motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out'
				}`
			: stage
				? `relative grid h-full w-full content-center gap-3 p-3 ${remotes.length > 1 ? 'sm:grid-cols-2' : ''}`
				: 'flex flex-wrap gap-3'}
		style={floating ? `transform: translate(${pos.x}px, ${pos.y}px)` : undefined}
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
	>
		{#if floating}
			<button
				type="button"
				class="sr-only self-end rounded-full bg-black/70 text-white focus-visible:not-sr-only focus-visible:flex focus-visible:size-8 focus-visible:items-center focus-visible:justify-center"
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
		{#each remotes as [id, stream] (id)}
			<figure
				class="relative m-0 overflow-hidden rounded-xl border-2 border-[var(--linen-50)] bg-[var(--blush-300)] shadow-lg {floating
					? ''
					: stage
						? 'mx-auto max-h-full w-full max-w-[min(100%,calc((100vh-12rem)*16/9))]'
						: 'w-48'}"
			>
				<video
					{@attach playStream(stream)}
					{@attach voiceLevel}
					data-remote-video
					class="pointer-events-none w-full object-cover {stage ? 'aspect-video' : 'aspect-[4/3]'}"
					playsinline
				></video>
				<figcaption class="absolute bottom-1 left-2 text-xs font-semibold text-white drop-shadow">
					{names[id] ?? ''}
				</figcaption>
			</figure>
		{/each}
		{#if call.localStream}
			<figure
				class="m-0 overflow-hidden rounded-xl border-2 border-[var(--linen-50)] bg-[var(--sage-400)] shadow-lg {floating
					? 'relative'
					: stage
						? remotes.length
							? 'absolute right-5 bottom-5 w-[clamp(96px,20%,220px)]'
							: 'relative mx-auto w-full max-w-xl'
						: 'relative w-48'}"
			>
				<video
					bind:this={localVideo}
					class="pointer-events-none aspect-[4/3] w-full -scale-x-100 object-cover"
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
