<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { Member } from '#lib/server/accounts.js';
	import type { Plan } from '#lib/server/together.js';
	import { localDateTime } from '#lib/time/dual-time.js';

	interface Props {
		visit: Plan | null;
		me: Member;
		partner: Member | null;
		now: Date;
	}
	let { visit, me, partner, now }: Props = $props();

	const left = $derived.by(() => {
		if (!visit) return null;
		const minutes = Math.max(0, Math.floor((visit.startsAt - now.getTime()) / 60_000));
		return {
			days: Math.floor(minutes / 1440),
			hours: Math.floor((minutes % 1440) / 60),
			minutes: minutes % 60
		};
	});
</script>

<section
	class="flex flex-col gap-6 rounded-2xl bg-band p-6 text-on-band sm:p-10"
	aria-labelledby="countdown-title"
>
	{#if visit && left}
		<h2 id="countdown-title" class="m-0 font-display text-2xl font-normal sm:text-3xl">
			{m.countdown_until({ title: visit.title })}
		</h2>
		<p class="m-0 flex flex-wrap items-end gap-x-8 gap-y-2" aria-live="off">
			{#each [[left.days, m.countdown_days()], [left.hours, m.countdown_hours()], [left.minutes, m.countdown_minutes()]] as const as [value, label] (label)}
				<span class="flex items-baseline gap-2">
					<span class="font-display text-[clamp(56px,11vw,120px)] leading-none tabular-nums">
						{value}
					</span>
					<span class="text-lg text-on-band-muted">{label}</span>
				</span>
			{/each}
		</p>
		<p class="m-0 flex flex-col gap-1 text-on-band-muted sm:flex-row sm:gap-6">
			<span>
				{m.countdown_your_time({
					when: localDateTime(new Date(visit.startsAt), me.timeZone, getLocale())
				})}
			</span>
			{#if partner}
				<span>
					{m.countdown_their_time({
						name: partner.name,
						when: localDateTime(new Date(visit.startsAt), partner.timeZone, getLocale())
					})}
				</span>
			{/if}
		</p>
	{:else}
		<h2 id="countdown-title" class="sr-only">{m.countdown_days()}</h2>
		<p class="m-0 max-w-xl font-display text-2xl font-normal">{m.countdown_empty()}</p>
	{/if}
</section>
