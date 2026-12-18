<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import type { Member } from '#lib/server/accounts.js';
	import type { Plan } from '#lib/server/together.js';
	import { accentButton, onBandButton } from '#lib/ui/styles.js';
	import { duration, when, whenPair } from './time-labels';

	/** Figma "Movie night card": the next call, date or movie night, in both clocks. */
	interface Props {
		plan: Plan | null;
		me: Member;
		partner: Member | null;
		now: Date;
		roomCode: string;
		onAdd: () => void;
		onEdit: (plan: Plan) => void;
	}
	let { plan, me, partner, now, roomCode, onAdd, onEdit }: Props = $props();
	const left = $derived(plan ? plan.startsAt - now.getTime() : 0);
</script>

<section
	class="flex flex-col items-start gap-3.5 rounded-2xl bg-band p-7 sm:p-9"
	aria-labelledby="next-title"
>
	<p class="m-0 text-body-s text-on-band-muted">{plan ? m.next_label() : m.room_ready_label()}</p>
	<h2 id="next-title" class="m-0 text-display-l text-on-band">
		{#if !plan}
			{m.room_ready_title()}
		{:else if left > 0}
			{m.next_starts_in({ title: plan.title, duration: duration(left) })}
		{:else}
			{m.next_started({ title: plan.title })}
		{/if}
	</h2>
	{#if plan}
		<p class="m-0 text-body-m text-on-band-muted">
			{partner
				? m.next_times({
						mine: whenPair(plan.startsAt, me.timeZone, partner.timeZone)[0],
						theirs: whenPair(plan.startsAt, me.timeZone, partner.timeZone)[1],
						name: partner.name
					})
				: m.next_times_alone({ mine: when(plan.startsAt, me.timeZone) })}
		</p>
	{/if}
	<div class="flex flex-wrap gap-2.5 pt-1.5">
		<a href={resolve(localizeHref(`/room/${roomCode}`) as Path)} class={accentButton}>
			{m.space_room_cta()}
		</a>
		{#if plan}
			<button type="button" class={onBandButton} onclick={() => onEdit(plan)}>
				{m.plan_change_time()}
			</button>
		{:else}
			<button type="button" class={onBandButton} onclick={onAdd}>{m.plan_add_link()}</button>
		{/if}
	</div>
</section>
