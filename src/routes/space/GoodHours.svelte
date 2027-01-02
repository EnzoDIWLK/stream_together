<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import type { Member } from '#lib/server/accounts.js';
	import type { FreeHours } from '#lib/server/together.js';
	import { formatHour, hoursAhead, sharedHoursAround } from '#lib/time/dual-time.js';
	import { input, primaryButton, secondaryButton } from '#lib/ui/styles.js';

	/** Figma "Good hours card": when you're both free, on a 24-hour strip in my time. */
	interface Props {
		me: Member;
		partner: Member | null;
		hours: Record<string, FreeHours>;
		now: Date;
		problem: boolean;
		onPlanCall: () => void;
	}
	let { me, partner, hours, now, problem, onPlanCall }: Props = $props();

	const mine = $derived(hours[me.id] ?? { from: 9, to: 23 });
	const theirs = $derived(partner ? hours[partner.id] : undefined);
	const ahead = $derived(partner ? hoursAhead(now, me.timeZone, partner.timeZone) : 0);
	const overlaps = $derived(theirs ? sharedHoursAround(mine, theirs, ahead) : []);
	const segments = $derived(partner ? overlaps : [mine]);
	const label = (h: number) => (h === 24 ? m.hours_midnight() : formatHour(h));
	const options = Array.from({ length: 25 }, (_, h) => h);
	const sentences = $derived(
		partner
			? overlaps.map((o) =>
					m.hours_sentence({
						from: formatHour(o.from),
						to: formatHour(o.to),
						theirFrom: formatHour(o.from + ahead),
						theirTo: formatHour(o.to + ahead),
						name: partner.name
					})
				)
			: []
	);
</script>

<section class="flex flex-col gap-3.5 rounded-xl bg-tint p-7" aria-labelledby="hours-title">
	<h2 id="hours-title" class="m-0 text-heading-m text-ink">{m.hours_title()}</h2>
	<p class="m-0 text-body-m text-on-tint">
		{#if !partner}
			{m.hours_hint_alone()}
		{:else if sentences.length}
			{sentences.join(' ')}
		{:else}
			{m.hours_none()}
		{/if}
	</p>
	<div class="relative h-3.5 overflow-hidden rounded-full bg-track-soft" aria-hidden="true">
		{#each segments as s (s.from)}
			<span
				class="absolute inset-y-0 rounded-[7px] bg-highlight"
				style:left="{(s.from / 24) * 100}%"
				style:right="{100 - (s.to / 24) * 100}%"
			></span>
		{/each}
	</div>
	<div class="flex justify-between text-body-s text-on-tint" aria-hidden="true">
		<span>00:00</span><span>12:00</span><span>24:00</span>
	</div>
	{#if partner}
		<button type="button" class="{primaryButton} self-start" onclick={onPlanCall}>
			{m.hours_plan_call()}
		</button>
	{/if}
	<details class="group" open={problem}>
		<summary class="cursor-pointer text-label-s text-ink underline underline-offset-2">
			{m.hours_change()}
		</summary>
		<form
			method="POST"
			action="?/freeHours"
			{@attach enhance(
				() =>
					({ update }) =>
						update({ reset: false })
			)}
			class="flex flex-col gap-3 pt-3"
		>
			<p class="m-0 text-body-s text-on-tint">
				{partner ? m.hours_hint({ name: partner.name }) : m.hours_hint_alone()}
			</p>
			<div class="flex flex-wrap items-end gap-3">
				<div class="flex flex-col gap-2">
					<label for="hours-from" class="text-label-s">{m.hours_from()}</label>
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
					<label for="hours-to" class="text-label-s">{m.hours_to()}</label>
					<select
						id="hours-to"
						name="to"
						class="{input} w-32"
						value={mine.to}
						aria-invalid={problem}
					>
						{#each options.slice(1) as h (h)}
							<option value={h}>{label(h)}</option>
						{/each}
					</select>
				</div>
				<button type="submit" class={secondaryButton}>{m.hours_save()}</button>
			</div>
			{#if problem}
				<p class="m-0 text-body-s text-ink-error" role="alert">{m.hours_problem()}</p>
			{/if}
		</form>
	</details>
</section>
