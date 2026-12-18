<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { guestRoomCode } from '../../../realtime/rooms.ts';
	import { newRoomCode, parseRoomCode } from '#lib/sync/room-code.js';
	import Field from '#lib/ui/Field.svelte';
	import { card, input, primaryButton, secondaryButton } from '#lib/ui/styles.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let pasted = $state('');
	let error = $state(false);

	const href = (path: string) => resolve(localizeHref(path) as Path);

	function join(event: SubmitEvent) {
		event.preventDefault();
		const code = parseRoomCode(pasted);
		error = !code;
		if (code) void goto(href(`/room/${code}`));
	}
</script>

<svelte:head><title>{m.room_title()}</title></svelte:head>

<main class="mx-auto flex max-w-3xl flex-col gap-8 px-5 pt-6 pb-24 sm:px-10">
	<h1 class="font-display text-[clamp(36px,5vw,56px)] leading-tight font-normal">
		{m.room_title()}
	</h1>

	{#if data.privateRoom}
		<section class="flex flex-col items-start gap-3 rounded-2xl bg-band p-6 text-on-band sm:p-8">
			<h2 class="m-0 font-display text-2xl font-normal">{m.room_private_title()}</h2>
			<p class="m-0 text-on-band-muted">{m.room_private_hint()}</p>
			<a
				href={href(`/room/${data.privateRoom}`)}
				class="{secondaryButton} border-[var(--color-border-on-band)] text-on-band"
			>
				{m.space_room_cta()}
			</a>
		</section>
	{/if}

	<section class={card}>
		<h2 class="m-0 font-display text-2xl font-normal">{m.room_guest_title()}</h2>
		<p class="m-0 text-ink-2">{m.room_guest_hint()}</p>
		<button
			type="button"
			class="{primaryButton} self-start"
			onclick={() => void goto(href(`/room/${guestRoomCode(newRoomCode())}`))}
		>
			{m.room_guest_create()}
		</button>
		<form class="pt-2" onsubmit={join} novalidate>
			<Field id="room-link" label={m.room_join_label()} error={error ? m.room_join_error() : null}>
				{#snippet children({ id, describedBy, invalid })}
					<div class="flex flex-wrap gap-3">
						<input
							{id}
							class="{input} min-w-0 flex-[1_1_240px]"
							bind:value={pasted}
							autocomplete="off"
							spellcheck="false"
							aria-describedby={describedBy}
							aria-invalid={invalid}
						/>
						<button type="submit" class={secondaryButton}>{m.room_join()}</button>
					</div>
				{/snippet}
			</Field>
		</form>
	</section>
</main>
