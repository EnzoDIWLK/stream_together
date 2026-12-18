<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import type { Member } from '#lib/server/accounts.js';
	import type { FreeHours } from '#lib/server/together.js';
	import { formatHour, hoursAhead, sharedHoursAround } from '#lib/time/dual-time.js';
	import { card, input, secondaryButton } from '#lib/ui/styles.js';

	interface Props {
		me: Member;
		partner: Member | null;
		hours: Record<string, FreeHours>;
		now: Date;
		problem: boolean;
	}
	let { me, partner, hours, now, problem }: Props = $props();

	const mine = $derived(hours[me.id] ?? { from: 9, to: 23 });
	const theirs = $derived(partner ? hours[partner.id] : undefined);
	const ahead = $derived(partner ? hoursAhead(now, me.timeZone, partner.timeZone) : 0);
	const overlaps = $derived(theirs ? sharedHoursAround(mine, theirs, ahead) : []);
	const range = (from: number, to: number) => `${formatHour(from)}–${formatHour(to)}`;
	const label = (h: number) => (h === 24 ? m.hours_midnight() : formatHour(h));
	const options = Array.from({ length: 25 }, (_, h) => h);
</script>

<section class={card} aria-labelledby="hours-title">
	<h2 id="hours-title" class="m-0 font-display text-3xl font-normal">{m.hours_title()}</h2>

	{#if partner && theirs}
		{#if overlaps.length}
			<ul class="m-0 flex list-none flex-col gap-2 p-0">
				{#each overlaps as o (o.from)}
					<li class="flex flex-col font-display text-2xl tabular-nums">
						<span>{m.plan_for_you({ when: range(o.from, o.to) })}</span>
						<span class="text-xl text-ink-2">
							{m.plan_for_them({ name: partner.name, when: range(o.from + ahead, o.to + ahead) })}
						</span>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="m-0 text-ink-2">{m.hours_none()}</p>
		{/if}
	{/if}

	<form
		method="POST"
		action="?/freeHours"
		use:enhance={() =>
			({ update }) =>
				update({ reset: false })}
		class="flex flex-col gap-3"
	>
		<p class="m-0 text-sm text-ink-3">
			{partner ? m.hours_hint({ name: partner.name }) : m.hours_hint_alone()}
		</p>
		<div class="flex flex-wrap items-end gap-3">
			<div class="flex flex-col gap-2">
				<label for="hours-from" class="text-sm font-semibold">{m.hours_from()}</label>
				<select
					id="hours-from"
					name="from"
					class="{input} w-32"
					value={mine.from}
					aria-invalid={problem}
				>
					{#each options.slice(0, 24) as h (h)}
						<option value={h}>{label(h)}</option>
					{/each}
				</select>
			</div>
			<div class="flex flex-col gap-2">
				<label for="hours-to" class="text-sm font-semibold">{m.hours_to()}</label>
				<select id="hours-to" name="to" class="{input} w-32" value={mine.to} aria-invalid={problem}>
					{#each options.slice(1) as h (h)}
						<option value={h}>{label(h)}</option>
					{/each}
				</select>
			</div>
			<button type="submit" class={secondaryButton}>{m.hours_save()}</button>
		</div>
		{#if problem}
			<p class="m-0 text-sm text-ink-error" role="alert">{m.hours_problem()}</p>
		{/if}
	</form>
</section>
