<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { Member } from '#lib/server/accounts.js';
	import type { Plan } from '#lib/server/together.js';
	import { secondaryButton } from '#lib/ui/styles.js';
	import { when } from './time-labels';

	/** Figma "Countdown card": days until the next visit. */
	interface Props {
		visit: Plan | null;
		me: Member;
		now: Date;
		onPlan: () => void;
		onEdit: (plan: Plan) => void;
	}
	let { visit, me, now, onPlan, onEdit }: Props = $props();

	const value = $derived.by(() => {
		if (!visit) return null;
		const hours = Math.max(0, (visit.startsAt - now.getTime()) / 3_600_000);
		if (hours < 24) return m.countdown_value_hours({ hours: Math.max(1, Math.ceil(hours)) });
		const days = Math.floor(hours / 24);
		return days === 1 ? m.countdown_value_one_day() : m.countdown_value_days({ days });
	});
</script>

<section
	class="flex flex-wrap items-end justify-between gap-5 rounded-2xl border border-line bg-surface p-7 sm:p-8"
	aria-labelledby="countdown-title"
>
	<div class="flex min-w-0 flex-col gap-1">
		<h2 id="countdown-title" class="m-0 text-body-s font-normal text-ink-3">
			{m.countdown_label()}
		</h2>
		{#if visit && value}
			<p class="m-0 text-number-countdown text-ink">{value}</p>
			<p class="m-0 text-body-m text-ink-2">
				{m.countdown_when({ title: visit.title, when: when(visit.startsAt, me.timeZone) })}
			</p>
		{:else}
			<p class="m-0 max-w-[28em] text-body-m text-ink-2">{m.countdown_empty()}</p>
		{/if}
	</div>
	{#if visit}
		<button type="button" class={secondaryButton} onclick={() => onEdit(visit)}>
			{m.countdown_edit_visit()}
		</button>
	{:else}
		<button type="button" class={secondaryButton} onclick={onPlan}>
			{m.countdown_plan_visit()}
		</button>
	{/if}
</section>
