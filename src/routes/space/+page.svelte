<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { differenceLabel } from '#lib/time/difference.js';
	import type { PlanKind } from '#lib/server/together.js';
	import { input, primaryButton, secondaryButton } from '#lib/ui/styles.js';
	import Field from '#lib/ui/Field.svelte';
	import Window from '#lib/ui/Window.svelte';
	import ComingUp from './ComingUp.svelte';
	import Countdown from './Countdown.svelte';
	import GoodHours from './GoodHours.svelte';
	import NextUp from './NextUp.svelte';
	import PlanDialog from './PlanDialog.svelte';
	import Watchlist from './Watchlist.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const pasteError = $derived(
		!form || !('problem' in form) || !form.problem
			? null
			: form.problem === 'invalid'
				? m.space_paste_invalid()
				: {
						'not-found': m.join_not_found,
						expired: m.join_expired,
						used: m.join_used,
						full: m.join_full,
						'own-invite': m.join_own_invite,
						'already-paired': m.join_already_paired
					}[form.problem]()
	);
	const space = $derived(data.space);
	const names = $derived(
		Object.fromEntries(
			[space.me, ...(space.partner ? [space.partner] : [])].map((p) => [p.id, p.name])
		)
	);
	const planForm = $derived(form && 'plan' in form ? (form.plan ?? null) : null);
	const filmForm = $derived(form && 'film' in form ? (form.film ?? null) : null);

	let now = $state(new Date());
	onMount(() => {
		const id = setInterval(() => (now = new Date()), 30_000);
		return () => clearInterval(id);
	});

	// Live updates: when either of you changes something, reload the page's data.
	onMount(() => {
		let pending: ReturnType<typeof setTimeout> | undefined;
		// Several changes in a row (or our own form's reload) trigger one refresh.
		const refresh = () => {
			clearTimeout(pending);
			pending = setTimeout(() => void invalidateAll(), 150);
		};
		const events = new EventSource(resolve('/space/events'));
		let dropped = false;
		events.addEventListener('message', refresh);
		events.addEventListener('error', () => (dropped = true));
		// After a dropped connection (sleep, network change), catch up on what was missed.
		events.addEventListener('open', () => {
			if (dropped) refresh();
			dropped = false;
		});
		const onVisible = () => {
			if (document.visibilityState === 'visible') refresh();
		};
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			clearTimeout(pending);
			events.close();
			document.removeEventListener('visibilitychange', onVisible);
		};
	});
	const city = (tz: string) => tz.split('/').at(-1)?.replaceAll('_', ' ') ?? tz;
	const inviteHref = $derived(resolve(localizeHref('/space/invite') as Path));

	/** The next call, date or other plan still to come (or started less than 3 hours ago). */
	const nextPlan = $derived(data.plans.find((p) => p.kind !== 'visit') ?? null);
	let planDialog: { open: (kind?: PlanKind) => void } | undefined = $state();
	function addPlan(kind: PlanKind = 'visit') {
		planDialog?.open(kind);
	}
</script>

<svelte:head><title>{m.space_title()}</title></svelte:head>

<main class="mx-auto flex max-w-[1440px] flex-col gap-6 px-5 pt-2 pb-16 md:px-10 lg:gap-8 xl:px-20">
	<h1 class="sr-only">{m.space_title()}</h1>

	<div class="grid gap-6 lg:grid-cols-2 lg:gap-8">
		<!-- Figma "Windows card": both clocks as windows -->
		<section
			class="flex flex-col gap-6 rounded-2xl border border-line bg-surface p-6 sm:p-9"
			aria-labelledby="windows-title"
		>
			<p id="windows-title" class="m-0 text-body-s text-ink-3">
				{space.partner
					? m.space_together_since({ name: space.partner.name })
					: m.space_waiting_partner()}
			</p>
			<div class="flex flex-1 items-end justify-center gap-5 sm:gap-9">
				<Window
					{now}
					timeZone={space.me.timeZone}
					who={m.space_you({ city: city(space.me.timeZone) })}
				/>
				{#if space.partner}
					<Window
						{now}
						timeZone={space.partner.timeZone}
						who={m.space_them({ name: space.partner.name, city: city(space.partner.timeZone) })}
						extra={differenceLabel(now, space.me.timeZone, space.partner.timeZone)}
					/>
				{:else}
					<div class="flex w-full max-w-[240px] flex-col gap-3">
						<Window {now} who={m.space_alone_label()} extra={m.space_window_empty()} />
						<a href={inviteHref} class="{primaryButton} self-start">{m.space_invite_cta()}</a>
					</div>
				{/if}
			</div>
		</section>

		<div class="flex flex-col gap-5">
			<NextUp
				plan={nextPlan}
				me={space.me}
				partner={space.partner}
				{now}
				roomCode={space.roomCode}
				onAdd={() => addPlan('call')}
			/>
			<Countdown visit={data.nextVisit} me={space.me} {now} onPlan={() => addPlan('visit')} />
		</div>
	</div>

	{#if !space.partner}
		<form
			method="POST"
			action="?/join"
			use:enhance
			class="flex flex-col gap-3 rounded-xl border border-line bg-surface p-7"
		>
			<Field
				id="partner-link"
				label={m.space_paste_label()}
				hint={m.space_paste_hint()}
				error={pasteError}
			>
				{#snippet children({ id, describedBy, invalid })}
					<div class="flex flex-wrap gap-3">
						<input
							{id}
							name="link"
							class="{input} min-w-0 flex-[1_1_260px]"
							value={form && 'link' in form ? form.link : ''}
							placeholder="https://…/join/…"
							autocomplete="off"
							spellcheck="false"
							required
							aria-describedby={describedBy}
							aria-invalid={invalid}
						/>
						<button type="submit" class={secondaryButton}>{m.space_paste_submit()}</button>
					</div>
				{/snippet}
			</Field>
		</form>
	{/if}

	<div class="grid items-stretch gap-6 md:grid-cols-2 xl:grid-cols-3">
		<ComingUp
			plans={data.plans}
			me={space.me}
			partner={space.partner}
			{names}
			onAdd={() => addPlan()}
		/>
		<Watchlist
			films={data.films}
			meId={space.me.id}
			{names}
			values={filmForm}
			problem={!!filmForm}
		/>
		<GoodHours
			me={space.me}
			partner={space.partner}
			hours={data.freeHours}
			{now}
			problem={!!(form && 'hoursProblem' in form)}
			onPlanCall={() => addPlan('call')}
		/>
	</div>
</main>

<PlanDialog
	bind:this={planDialog}
	me={space.me}
	partner={space.partner}
	values={planForm}
	problem={planForm?.problem ?? null}
/>
