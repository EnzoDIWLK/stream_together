<script lang="ts" module>
	import type { Plan, PlanKind } from '#lib/server/together.js';

	export interface OpenOptions {
		kind?: PlanKind;
		/** Edit this plan instead of adding one. */
		plan?: Plan;
		/** Start time as a datetime-local value, in my time. */
		when?: string;
		title?: string;
	}
</script>

<script lang="ts">
	import { enhance } from '$app/forms';
	import { m } from '#lib/paraglide/messages.js';
	import type { Member } from '#lib/server/accounts.js';
	import type { PlanKind as Kind } from '#lib/server/together.js';
	import { toLocalInput } from '#lib/time/dual-time.js';
	import { input, primaryButton, secondaryButton } from '#lib/ui/styles.js';

	/** The "Add a plan" form, in a modal dialog opened from the cards. */
	interface Props {
		me: Member;
		partner: Member | null;
		values: { kind: string; title: string; when: string } | null;
		problem: 'kind' | 'title' | 'when' | null;
	}
	let { me, partner, values, problem }: Props = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let kind = $state<string>('visit');
	let title = $state('');
	let when = $state('');
	let editing = $state<string | null>(null);

	/** Opens the dialog to add a plan (a kind, time or title can be filled in), or to edit one. */
	export function open(options: OpenOptions = {}) {
		editing = options.plan?.id ?? null;
		kind = options.plan?.kind ?? options.kind ?? 'visit';
		title = options.plan?.title ?? options.title ?? '';
		when = options.plan ? toLocalInput(options.plan.startsAt, me.timeZone) : (options.when ?? '');
		dialog?.showModal();
	}

	// A refused plan comes back with its values: show them again, with the reason.
	$effect(() => {
		if (problem && values) {
			kind = values.kind;
			title = values.title;
			when = values.when;
			if (!dialog?.open) dialog?.showModal();
		}
	});

	const kindLabel: Record<Kind, () => string> = {
		visit: m.plan_kind_visit,
		call: m.plan_kind_call,
		date: m.plan_kind_date,
		other: m.plan_kind_other
	};
	const kinds = Object.keys(kindLabel) as Kind[];
	const city = (tz: string) => tz.split('/').at(-1)?.replaceAll('_', ' ') ?? tz;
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

<dialog
	bind:this={dialog}
	aria-labelledby="plan-dialog-title"
	class="m-auto w-[min(560px,calc(100vw-24px))] rounded-2xl border border-line bg-surface p-0 text-ink shadow-raised backdrop:bg-[rgb(30_24_20/0.45)]"
>
	<form
		method="POST"
		action="?/addPlan"
		use:enhance={() =>
			async ({ result, update }) => {
				await update();
				if (result.type === 'success') dialog?.close();
			}}
		class="grid gap-4 p-7 sm:grid-cols-[auto_1fr] sm:p-8"
		novalidate
	>
		<h2 id="plan-dialog-title" class="m-0 text-heading-m sm:col-span-2">
			{editing ? m.plan_dialog_edit() : m.plan_dialog_title()}
		</h2>
		{#if editing}<input type="hidden" name="id" value={editing} />{/if}
		<div class="flex flex-col gap-2">
			<label for="plan-kind" class="text-label-s">{m.plan_kind_label()}</label>
			<select id="plan-kind" name="kind" class={input} bind:value={kind}>
				{#each kinds as k (k)}
					<option value={k}>{kindLabel[k]()}</option>
				{/each}
			</select>
		</div>
		<div class="flex flex-col gap-2">
			<label for="plan-title" class="text-label-s">{m.plan_title_label()}</label>
			<input
				id="plan-title"
				name="title"
				class={input}
				maxlength="80"
				required
				bind:value={title}
				placeholder={m.plan_title_placeholder()}
				aria-invalid={problem === 'title'}
				aria-describedby={error ? 'plan-error' : undefined}
			/>
		</div>
		<div class="flex flex-col gap-2">
			<label for="plan-when" class="text-label-s">{m.plan_when_label()}</label>
			<input
				id="plan-when"
				name="when"
				type="datetime-local"
				class={input}
				required
				bind:value={when}
				aria-invalid={problem === 'when'}
				aria-describedby={error ? 'plan-error' : undefined}
			/>
		</div>
		{#if partner}
			<fieldset class="m-0 flex flex-col gap-1 border-0 p-0">
				<legend class="pb-2 text-label-s">{m.plan_zone_label()}</legend>
				<label class="flex min-h-8 items-center gap-2 text-body-m">
					<input type="radio" name="zone" value="mine" checked />
					{m.plan_zone_mine({ city: city(me.timeZone) })}
				</label>
				<label class="flex min-h-8 items-center gap-2 text-body-m">
					<input type="radio" name="zone" value="partner" />
					{m.plan_zone_partner({ name: partner.name, city: city(partner.timeZone) })}
				</label>
			</fieldset>
		{/if}
		{#if error}
			<p id="plan-error" class="m-0 text-body-s text-ink-error sm:col-span-2" role="alert">
				{error}
			</p>
		{/if}
		<div class="flex flex-wrap gap-3 sm:col-span-2">
			<button type="submit" class={primaryButton}>{editing ? m.plan_save() : m.plan_add()}</button>
			<button type="button" class={secondaryButton} onclick={() => dialog?.close()}>
				{m.plan_cancel()}
			</button>
		</div>
	</form>
</dialog>
