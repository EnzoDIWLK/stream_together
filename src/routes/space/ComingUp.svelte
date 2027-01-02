<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { Member } from '#lib/server/accounts.js';
	import type { Plan } from '#lib/server/together.js';
	import { cardLink } from '#lib/ui/styles.js';
	import { when, whenPair } from './time-labels';

	/** Figma "Coming up" card: each plan with its time in both clocks. */
	interface Props {
		plans: Plan[];
		me: Member;
		partner: Member | null;
		names: Record<string, string>;
		onAdd: () => void;
		onEdit: (plan: Plan) => void;
		/** All plans, when more exist than shown: adds a link to the Plans page. */
		total?: number;
		title?: string;
	}
	let { plans, me, partner, names, onAdd, onEdit, total = 0, title }: Props = $props();
</script>

<section
	id="plans"
	class="flex flex-col gap-3.5 rounded-xl border border-line bg-surface p-7"
	aria-labelledby="plans-title"
>
	<div class="flex items-center justify-between gap-3">
		<h2 id="plans-title" class="m-0 text-heading-m text-ink">{title ?? m.coming_title()}</h2>
		<button type="button" class={cardLink} onclick={onAdd}>{m.plan_add_link()}</button>
	</div>
	{#if plans.length}
		<ul class="m-0 flex list-none flex-col gap-3.5 p-0">
			{#each plans as plan (plan.id)}
				<li class="flex items-start justify-between gap-3 border-b border-line pb-3">
					<div class="flex min-w-0 flex-col items-start">
						<span class="text-label-m break-words text-ink">{plan.title}</span>
						{#if plan.createdBy && names[plan.createdBy]}
							<span class="text-body-s text-ink-3">
								{m.plan_added_by({ name: names[plan.createdBy] ?? '' })}
							</span>
						{/if}
						<div class="flex gap-3">
							<button
								type="button"
								class="min-h-8 text-body-s text-ink-3 underline underline-offset-2 hover:text-ink"
								aria-label={m.plan_edit_label({ title: plan.title })}
								onclick={() => onEdit(plan)}
							>
								{m.plan_edit()}
							</button>
							<form method="POST" action="?/deletePlan" {@attach enhance()}>
								<input type="hidden" name="id" value={plan.id} />
								<button
									type="submit"
									class="min-h-8 text-body-s text-ink-3 underline underline-offset-2 hover:text-ink"
									aria-label={m.plan_remove_label({ title: plan.title })}
								>
									{m.plan_remove()}
								</button>
							</form>
						</div>
					</div>
					<p class="m-0 shrink-0 text-right text-body-s text-ink-2">
						<span class="block">{m.plan_time_you({ when: when(plan.startsAt, me.timeZone) })}</span>
						{#if partner}
							<span class="block">
								{m.plan_time_them({
									when: whenPair(plan.startsAt, me.timeZone, partner.timeZone)[1],
									name: partner.name
								})}
							</span>
						{/if}
					</p>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 text-body-m text-ink-2">{m.plans_empty()}</p>
	{/if}
	{#if total > plans.length}
		<a href={resolve(localizeHref('/space/plans') as Path)} class="{cardLink} self-start">
			{m.plans_see_all({ count: total })}
		</a>
	{/if}
</section>
