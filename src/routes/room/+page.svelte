<script lang="ts">
	import type { Path } from '$app/types';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { newRoomCode, parseRoomCode } from '#lib/sync/room-code.js';

	let input = $state('');
	let error = $state(false);

	function open(code: string) {
		void goto(resolve(localizeHref(`/room/${code}`) as Path));
	}

	function join(event: SubmitEvent) {
		event.preventDefault();
		const code = parseRoomCode(input);
		error = !code;
		if (code) open(code);
	}
</script>

<main class="mx-auto flex max-w-3xl flex-col gap-10 px-5 pt-6 pb-24 sm:px-10">
	<div class="flex flex-col gap-4">
		<h1 class="font-display text-[clamp(36px,5vw,56px)] leading-tight font-normal">
			{m.room_title()}
		</h1>
		<p class="text-lg text-ink-2">{m.room_intro()}</p>
	</div>

	<button
		type="button"
		class="self-start rounded-full bg-inverse px-6 py-3.5 font-semibold text-on-inverse"
		onclick={() => open(newRoomCode())}
	>
		{m.room_create()}
	</button>

	<form
		class="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-6"
		onsubmit={join}
		novalidate
	>
		<label for="room-code" class="text-sm font-semibold">{m.room_join_label()}</label>
		<div class="flex flex-wrap gap-3">
			<input
				id="room-code"
				class="min-w-0 flex-[1_1_240px] rounded-xl border bg-page px-4 py-3 {error
					? 'border-[var(--color-border-error)]'
					: 'border-line'}"
				bind:value={input}
				aria-invalid={error}
				aria-describedby={error ? 'room-code-error' : undefined}
				autocomplete="off"
				spellcheck="false"
			/>
			<button
				type="submit"
				class="rounded-full border-[1.5px] border-line-strong px-6 py-3 font-semibold"
			>
				{m.room_join()}
			</button>
		</div>
		{#if error}
			<p id="room-code-error" class="text-sm text-ink-error">{m.room_join_error()}</p>
		{/if}
	</form>
</main>
