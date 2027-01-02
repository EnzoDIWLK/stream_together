<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { liveSpaceUpdates } from '#lib/live.js';
	import type { Plan } from '#lib/server/together.js';
	import ComingUp from '../ComingUp.svelte';
	import PlanDialog, { type OpenOptions } from '../PlanDialog.svelte';
	import { when } from '../time-labels';
	import TimeHelper from './TimeHelper.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	liveSpaceUpdates();

	const space = $derived(data.space);
	const names = $derived(
		Object.fromEntries(
			[space.me, ...(space.partner ? [space.partner] : [])].map((p) => [p.id, p.name])
		)
	);
	const planForm = $derived(form && 'plan' in form ? (form.plan ?? null) : null);
	let dialog: { open: (options?: OpenOptions) => void } | undefined = $state();
	const edit = (plan: Plan) => dialog?.open({ plan });
	function pickTime(wall: string) {
		dialog?.open({ kind: 'date', title: m.movie_night(), when: wall });
	}
</script>

<svelte:head><title>{m.plans_page_title()}</title></svelte:head>

<main class="mx-auto flex max-w-[1100px] flex-col gap-8 px-5 pt-2 pb-16 md:px-10">
	<h1 class="m-0 text-display-l">{m.plans_page_title()}</h1>

	{#if space.partner}
		<TimeHelper me={space.me} partner={space.partner} hours={data.freeHours} onPick={pickTime} />
	{/if}

	<ComingUp
		plans={data.plans}
		me={space.me}
		partner={space.partner}
		{names}
		title={m.plans_upcoming()}
		onAdd={() => dialog?.open({ kind: 'date' })}
		onEdit={edit}
	/>

	{#if data.past.length}
		<section
			class="flex flex-col gap-3 rounded-xl border border-line bg-surface p-7"
			aria-labelledby="past-title"
		>
			<h2 id="past-title" class="m-0 text-heading-m">{m.plans_past()}</h2>
			<ul class="m-0 flex list-none flex-col p-0">
				{#each data.past as plan (plan.id)}
					<li class="flex items-center justify-between gap-3 border-b border-line py-2.5">
						<span class="text-body-m text-ink-2">{plan.title}</span>
						<span class="flex items-center gap-3 text-body-s text-ink-3">
							{when(plan.startsAt, space.me.timeZone)}
							<form method="POST" action="?/deletePlan" {@attach enhance()}>
								<input type="hidden" name="id" value={plan.id} />
								<button
									type="submit"
									class="min-h-8 underline underline-offset-2 hover:text-ink"
									aria-label={m.plan_remove_label({ title: plan.title })}
								>
									{m.plan_remove()}
								</button>
							</form>
						</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</main>

<PlanDialog
	bind:this={dialog}
	me={space.me}
	partner={space.partner}
	values={planForm}
	problem={planForm?.problem ?? null}
/>
