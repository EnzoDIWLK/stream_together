<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { Member } from '#lib/server/accounts.js';
	import type { FreeHours } from '#lib/server/together.js';
	import { localHour, localTime, toLocalInput, zonedTimeToUtc } from '#lib/time/dual-time.js';

	/**
	 * Time-zone helper for movie nights: every hour of a chosen day in my time, next to my
	 * partner's clock, marked by who is usually free then.
	 */
	interface Props {
		me: Member;
		partner: Member;
		hours: Record<string, FreeHours>;
		onPick: (when: string) => void;
	}
	let { me, partner, hours, onPick }: Props = $props();

	// Today in my time zone, until the person picks another day.
	let picked = $state('');
	const day = $derived(picked || toLocalInput(Date.now(), me.timeZone).slice(0, 10));
	const mine = $derived(hours[me.id] ?? { from: 9, to: 23 });
	const theirs = $derived(hours[partner.id] ?? { from: 9, to: 23 });
	const inRange = (h: number, r: FreeHours) => h >= r.from && h < r.to;
	const weekday = (at: number, tz: string) =>
		new Intl.DateTimeFormat(getLocale() === 'en' ? 'en-GB' : getLocale(), {
			weekday: 'short',
			timeZone: tz
		}).format(new Date(at));

	const rows = $derived(
		Array.from({ length: 24 }, (_, h) => {
			const wall = `${day}T${String(h).padStart(2, '0')}:00`;
			const at = zonedTimeToUtc(wall, me.timeZone) ?? 0;
			const theirHour = localHour(new Date(at), partner.timeZone);
			const meFree = inRange(h, mine);
			const themFree = inRange(theirHour, theirs);
			const sameDay = toLocalInput(at, partner.timeZone).slice(0, 10) === day;
			const past = at < Date.now();
			return {
				h,
				wall,
				mineLabel: localTime(new Date(at), me.timeZone),
				theirLabel: `${sameDay ? '' : `${weekday(at, partner.timeZone)} `}${localTime(new Date(at), partner.timeZone)}`,
				both: meFree && themFree,
				canPlan: meFree && themFree && !past,
				status:
					meFree && themFree
						? m.helper_both()
						: meFree
							? m.helper_only_you()
							: themFree
								? m.helper_only_them({ name: partner.name })
								: m.helper_nobody()
			};
		})
	);
	const best = $derived(rows.filter((r) => r.canPlan));
</script>

<section
	class="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6 sm:p-8"
	aria-labelledby="helper-title"
>
	<div class="flex flex-wrap items-end justify-between gap-4">
		<div class="flex flex-col gap-1">
			<h2 id="helper-title" class="m-0 text-heading-m">{m.helper_title()}</h2>
			<p class="m-0 max-w-[36em] text-body-m text-ink-2">
				{best.length
					? m.helper_summary({ count: best.length })
					: m.helper_none({ name: partner.name })}
			</p>
		</div>
		<div class="flex flex-col gap-2">
			<label for="helper-day" class="text-label-s">{m.helper_day()}</label>
			<input
				id="helper-day"
				type="date"
				class="min-h-12 rounded-md border border-line bg-page px-3 text-body-m"
				value={day}
				onchange={(e) => (picked = e.currentTarget.value)}
			/>
		</div>
	</div>
	<table class="w-full border-collapse text-body-s">
		<caption class="sr-only">{m.helper_title()}</caption>
		<thead>
			<tr class="text-left text-ink-3">
				<th scope="col" class="py-2 font-normal">{m.helper_col_you()}</th>
				<th scope="col" class="py-2 font-normal">{m.helper_col_them({ name: partner.name })}</th>
				<th scope="col" class="py-2 font-normal">{m.helper_col_who()}</th>
				<th scope="col" class="py-2"><span class="sr-only">{m.helper_col_action()}</span></th>
			</tr>
		</thead>
		<tbody>
			{#each rows as row (row.h)}
				<tr class="border-t border-line {row.both ? 'bg-tint' : ''}">
					<th scope="row" class="py-1.5 pl-2 text-left font-semibold tabular-nums">
						{row.mineLabel}
					</th>
					<td class="py-1.5 tabular-nums">{row.theirLabel}</td>
					<td class="py-1.5 {row.both ? 'font-semibold text-ink' : 'text-ink-3'}">{row.status}</td>
					<td class="py-1 pr-2 text-right">
						{#if row.canPlan}
							<button
								type="button"
								class="min-h-9 rounded-full bg-inverse px-3 text-label-s text-on-inverse"
								aria-label={m.helper_plan_label({ time: row.mineLabel })}
								onclick={() => onPick(row.wall)}
							>
								{m.helper_plan()}
							</button>
						{/if}
					</td>
				</tr>
			{/each}
		</tbody>
	</table>
</section>
