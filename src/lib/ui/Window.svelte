<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { localHour, localTime, partOfDay } from '#lib/time/dual-time.js';
	import { localSunHours, skyAt, type SkyMode } from '#lib/time/sun.js';
	import Sky from './Sky.svelte';

	/**
	 * One person's window (Figma "Window", 4:94): the sky follows their local time, with
	 * their clock, name and city below. Always shown as a pair, one per partner.
	 * Without a time zone it is an unlit window waiting for the partner.
	 */
	interface Props {
		now: Date;
		timeZone?: string | null;
		who: string;
		/** Added after the time of day, e.g. "7 hours ahead". */
		extra?: string | null;
		/** Narrower window for small cards. */
		size?: 'm' | 'l';
	}
	let { now, timeZone = null, who, extra = null, size = 'l' }: Props = $props();

	/** Simple (6:00–18:00) or real sunrise and sunset, as the person chose in Settings. */
	const user = $derived((page.data as { user?: { sky?: SkyMode } | null }).user);
	const mode = $derived<SkyMode>(user?.sky ?? 'simple');
	const hour = $derived(timeZone ? localHour(now, timeZone) : 0);
	const sky = $derived(timeZone ? skyAt(hour, localSunHours(now, timeZone, mode)) : null);
	const parts = {
		morning: m.part_morning,
		lunchtime: m.part_lunchtime,
		afternoon: m.part_afternoon,
		evening: m.part_evening,
		night: m.part_night
	};
	const note = $derived.by(() => {
		if (!timeZone) return extra;
		const weekday = new Intl.DateTimeFormat(getLocale(), { weekday: 'long', timeZone }).format(now);
		const when = m.window_note({ weekday, part: parts[partOfDay(hour)]() });
		return extra ? `${when}${m.list_separator()}${extra}` : when;
	});
</script>

<figure class="m-0 flex w-full flex-col gap-3 {size === 'l' ? 'max-w-[240px]' : 'max-w-[180px]'}">
	<div
		class="relative aspect-[240/300] w-full overflow-hidden [border-radius:50%_50%_14px_14px/40%_40%_14px_14px] bg-frame"
	>
		{#if sky}
			<Sky {sky} />
		{:else}
			<div
				class="absolute top-[3.333%] left-[4.167%] h-[93.333%] w-[91.667%] [border-radius:50%_50%_6px_6px/39.3%_39.3%_6px_6px] bg-track-soft"
			></div>
		{/if}
	</div>
	<figcaption class="flex flex-col gap-0.5">
		{#if timeZone}
			<span class="text-number-clock text-ink tabular-nums">{localTime(now, timeZone)}</span>
		{/if}
		<span class="text-label-m text-ink">{who}</span>
		{#if note}<span class="text-body-s text-ink-3">{note}</span>{/if}
	</figcaption>
</figure>
