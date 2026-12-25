<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { volumeAdjustable, type RoomSound } from './sound.svelte';

	/**
	 * The "Sound" button of the player: one slider for the film, one for the other people's
	 * voices, each with a mute button. Only this browser's sound changes.
	 */
	interface Props {
		sound: RoomSound;
		/** "Vicky's voice", or "Voices" in a guest room. */
		voiceLabel: string;
	}
	let { sound, voiceLabel }: Props = $props();

	let sliders = $state(true);
	let panel = $state<HTMLDetailsElement | null>(null);

	/** Closes the panel on Escape or a click elsewhere, like a menu. */
	function closeOutside(event: Event) {
		if (!panel?.open) return;
		if (event instanceof KeyboardEvent) {
			if (event.key !== 'Escape') return;
			panel.open = false;
			panel.querySelector('summary')?.focus();
		} else if (!panel.contains(event.target as Node)) {
			panel.open = false;
		}
	}
	onMount(() => {
		sliders = volumeAdjustable();
	});

	const percent = (v: number) => Math.round(v * 100);
	const set = (key: 'film' | 'voice') => (e: Event) => {
		sound[key] = Number((e.currentTarget as HTMLInputElement).value) / 100;
		if (sound[key] > 0) sound[key === 'film' ? 'filmMuted' : 'voiceMuted'] = false;
		sound.save();
	};
	const toggle = (key: 'filmMuted' | 'voiceMuted') => () => {
		sound[key] = !sound[key];
		sound.save();
	};

	const rows = $derived([
		{
			key: 'film' as const,
			mute: 'filmMuted' as const,
			label: m.sound_film(),
			level: sound.film,
			muted: sound.filmMuted
		},
		{
			key: 'voice' as const,
			mute: 'voiceMuted' as const,
			label: voiceLabel,
			level: sound.voice,
			muted: sound.voiceMuted
		}
	]);
</script>

<svelte:window onkeydown={closeOutside} onpointerdown={closeOutside} />

<details class="relative" bind:this={panel}>
	<summary
		class="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border-[1.5px] border-[var(--color-border-on-band)] px-4 py-2 text-sm font-semibold text-on-band [&::-webkit-details-marker]:hidden"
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
			<path d="M11 5 6 9H2v6h4l5 4z" />
			<path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
		</svg>
		{m.sound_button()}
	</summary>
	<div
		class="absolute right-0 bottom-full z-20 mb-2 flex w-72 max-w-[calc(100vw-2.5rem)] flex-col gap-4 rounded-xl bg-band-raised p-4 shadow-lg ring-1 ring-[var(--color-border-on-band)]"
	>
		{#each rows as row (row.key)}
			<div class="flex flex-col gap-2">
				<div class="flex items-center justify-between gap-3">
					<span id="sound-{row.key}-label" class="text-sm font-semibold text-on-band">
						{row.label}
					</span>
					{#if sliders}
						<span class="text-sm text-on-band-muted tabular-nums" aria-hidden="true">
							{row.muted ? '0' : percent(row.level)}%
						</span>
					{/if}
				</div>
				<div class="flex items-center gap-3">
					<button
						type="button"
						class="flex size-11 shrink-0 items-center justify-center rounded-full border-[1.5px] border-[var(--color-border-on-band)] text-on-band"
						aria-pressed={row.muted}
						aria-label={row.muted
							? m.sound_unmute({ what: row.label })
							: m.sound_mute({ what: row.label })}
						onclick={toggle(row.mute)}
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
							<path d="M11 5 6 9H2v6h4l5 4z" />
							{#if row.muted}
								<path d="m22 9-6 6M16 9l6 6" />
							{:else}
								<path d="M15.5 8.5a5 5 0 0 1 0 7" />
							{/if}
						</svg>
					</button>
					{#if sliders}
						<input
							type="range"
							aria-labelledby="sound-{row.key}-label"
							class="min-w-0 flex-1 accent-[var(--color-bg-accent)]"
							min="0"
							max="100"
							step="5"
							value={row.muted ? 0 : percent(row.level)}
							aria-valuetext="{row.muted ? 0 : percent(row.level)}%"
							oninput={set(row.key)}
						/>
					{:else}
						<span class="text-sm text-on-band-muted">
							{row.muted ? m.sound_off() : m.sound_on()}
						</span>
					{/if}
				</div>
			</div>
		{/each}
		{#if sliders}
			<label class="flex cursor-pointer items-start gap-3 text-sm text-on-band">
				<input
					type="checkbox"
					class="mt-0.5 size-5 shrink-0 accent-[var(--color-bg-accent)]"
					checked={sound.duck}
					onchange={(e) => {
						sound.duck = e.currentTarget.checked;
						sound.save();
					}}
				/>
				<span class="flex flex-col gap-0.5">
					<span class="font-semibold">{m.sound_duck()}</span>
					<span class="text-on-band-muted">{m.sound_duck_hint()}</span>
				</span>
			</label>
		{:else}
			<p class="m-0 text-sm text-on-band-muted">{m.sound_ios_hint()}</p>
		{/if}
	</div>
</details>
