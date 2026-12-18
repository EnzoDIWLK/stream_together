<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { Member } from '#lib/server/accounts.js';
	import type { Plan, PlanKind } from '#lib/server/together.js';
	import { localDateTime } from '#lib/time/dual-time.js';
	import { card, input, secondaryButton } from '#lib/ui/styles.js';

	interface Props {
		plans: Plan[];
		me: Member;
		partner: Member | null;
		names: Record<string, string>;
		values: { kind: string; title: string; when: string } | null;
		problem: 'kind' | 'title' | 'when' | null;
	}
	let { plans, me, partner, names, values, problem }: Props = $props();

	const kindLabel: Record<PlanKind, () => string> = {
		visit: m.plan_kind_visit,
		call: m.plan_kind_call,
		date: m.plan_kind_date,
		other: m.plan_kind_other
	};
	const kinds = Object.keys(kindLabel) as PlanKind[];
	const city = (tz: string) => tz.split('/').at(-1)?.replaceAll('_', ' ') ?? tz;
	const when = (at: number, tz: string) => localDateTime(new Date(at), tz, getLocale());
	const error = $derived(
		problem === 'title'
			? m.plan_problem_title()
			: problem === 'when'
				? m.plan_problem_when()
				: problem === 'kind'
					? m.plan_problem_kind()
					: null
	);
</script>

<section class={card} aria-labelledby="plans-title">
	<h2 id="plans-title" class="m-0 font-display text-3xl font-normal">{m.plans_title()}</h2>

	{#if plans.length}
		<ul class="m-0 flex list-none flex-col p-0">
			{#each plans as plan (plan.id)}
				<li class="flex items-start gap-4 border-t border-line py-4 first:border-t-0 first:pt-0">
					<span
						class="mt-0.5 shrink-0 rounded-full px-3 py-1 text-sm font-semibold {plan.kind ===
						'visit'
							? 'bg-accent text-on-accent'
							: 'bg-tint text-ink'}"
					>
						{kindLabel[plan.kind]()}
					</span>
					<div class="flex min-w-0 flex-1 flex-col gap-1">
						<p class="m-0 font-semibold break-words">{plan.title}</p>
						<p class="m-0 text-sm text-ink-2">
							{m.plan_for_you({ when: when(plan.startsAt, me.timeZone) })}
						</p>
						{#if partner}
							<p class="m-0 text-sm text-ink-2">
								{m.plan_for_them({
									name: partner.name,
									when: when(plan.startsAt, partner.timeZone)
								})}
							</p>
						{/if}
						{#if plan.createdBy && names[plan.createdBy]}
							<p class="m-0 text-sm text-ink-3">
								{m.plan_added_by({ name: names[plan.createdBy] ?? '' })}
							</p>
						{/if}
					</div>
					<form method="POST" action="?/deletePlan" use:enhance>
						<input type="hidden" name="id" value={plan.id} />
						<button
							type="submit"
							class="rounded-full px-3 py-2 text-sm text-ink-2 underline underline-offset-4 hover:text-ink"
							aria-label={m.plan_remove_label({ title: plan.title })}
						>
							{m.plan_remove()}
						</button>
					</form>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="m-0 text-ink-2">{m.plans_empty()}</p>
	{/if}

	<form
		method="POST"
		action="?/addPlan"
		use:enhance
		class="grid gap-4 border-t border-line pt-5 sm:grid-cols-[auto_1fr]"
		novalidate
	>
		<div class="flex flex-col gap-2">
			<label for="plan-kind" class="text-sm font-semibold">{m.plan_kind_label()}</label>
			<select id="plan-kind" name="kind" class={input} value={values?.kind ?? 'visit'}>
				{#each kinds as kind (kind)}
					<option value={kind}>{kindLabel[kind]()}</option>
				{/each}
			</select>
		</div>
		<div class="flex flex-col gap-2">
			<label for="plan-title" class="text-sm font-semibold">{m.plan_title_label()}</label>
			<input
				id="plan-title"
				name="title"
				class={input}
				maxlength="80"
				required
				value={values?.title ?? ''}
				placeholder={m.plan_title_placeholder()}
				aria-invalid={problem === 'title'}
				aria-describedby={error ? 'plan-error' : undefined}
			/>
		</div>
		<div class="flex flex-col gap-2">
			<label for="plan-when" class="text-sm font-semibold">{m.plan_when_label()}</label>
			<input
				id="plan-when"
				name="when"
				type="datetime-local"
				class={input}
				required
				value={values?.when ?? ''}
				aria-invalid={problem === 'when'}
				aria-describedby={error ? 'plan-error' : undefined}
			/>
		</div>
		{#if partner}
			<fieldset class="m-0 flex flex-col gap-2 border-0 p-0">
				<legend class="pb-2 text-sm font-semibold">{m.plan_zone_label()}</legend>
				<label class="flex items-center gap-2">
					<input type="radio" name="zone" value="mine" checked />
					{m.plan_zone_mine({ city: city(me.timeZone) })}
				</label>
				<label class="flex items-center gap-2">
					<input type="radio" name="zone" value="partner" />
					{m.plan_zone_partner({ name: partner.name, city: city(partner.timeZone) })}
				</label>
			</fieldset>
		{/if}
		{#if error}
			<p id="plan-error" class="m-0 text-sm text-ink-error sm:col-span-2" role="alert">{error}</p>
		{/if}
		<div class="sm:col-span-2">
			<button type="submit" class={secondaryButton}>{m.plan_add()}</button>
		</div>
	</form>
</section>
