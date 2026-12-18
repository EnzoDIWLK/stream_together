<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import Field from '#lib/ui/Field.svelte';
	import { card, input, primaryButton } from '#lib/ui/styles.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let timeZone = $state('');
	// The official list misses some names devices use ("UTC", older ones like "Asia/Calcutta"),
	// so the device's own time zone is always offered and picked by default.
	let zones = $derived([...data.timeZones]);
	onMount(() => {
		const own = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
		if (!zones.includes(own)) zones = [own, ...zones];
		timeZone ||= own;
	});
	$effect(() => {
		if (form?.timeZone) timeZone = form.timeZone;
	});

	const errorText = {
		'email-invalid': m.error_email_invalid,
		'email-taken': m.error_email_taken,
		'password-short': m.error_password_short,
		'name-missing': m.error_name_missing,
		'time-zone-invalid': m.error_time_zone_invalid
	};
	const has = (e: keyof typeof errorText) => (form?.errors.includes(e) ? errorText[e]() : null);
	const signinHref = $derived(
		resolve(localizeHref(data.invite ? `/signin?invite=${data.invite}` : '/signin') as Path)
	);
</script>

<svelte:head><title>{m.signup_title()}</title></svelte:head>

<main class="mx-auto flex max-w-xl flex-col gap-8 px-5 pt-6 pb-24 sm:px-10">
	<div class="flex flex-col gap-3">
		<h1 class="font-display text-[clamp(36px,5vw,52px)] leading-tight font-normal">
			{m.signup_title()}
		</h1>
		<p class="text-lg text-ink-2">
			{data.inviterName ? m.signup_intro_invite({ name: data.inviterName }) : m.signup_intro()}
		</p>
	</div>

	<form method="POST" class={card} use:enhance novalidate>
		{#if form && 'limited' in form}
			<p class="m-0 rounded-xl bg-tint px-4 py-3 text-ink-error" role="alert">
				{m.error_signup_limited()}
			</p>
		{/if}
		{#if data.invite}<input type="hidden" name="invite" value={data.invite} />{/if}
		<Field id="name" label={m.form_name()} hint={m.form_name_hint()} error={has('name-missing')}>
			{#snippet children({ id, describedBy, invalid })}
				<input
					{id}
					name="name"
					class={input}
					value={form?.name ?? ''}
					autocomplete="given-name"
					maxlength="40"
					required
					aria-describedby={describedBy}
					aria-invalid={invalid}
				/>
			{/snippet}
		</Field>
		<Field id="email" label={m.form_email()} error={has('email-invalid') ?? has('email-taken')}>
			{#snippet children({ id, describedBy, invalid })}
				<input
					{id}
					name="email"
					type="email"
					class={input}
					value={form?.email ?? ''}
					autocomplete="email"
					required
					aria-describedby={describedBy}
					aria-invalid={invalid}
				/>
			{/snippet}
		</Field>
		<Field
			id="password"
			label={m.form_password()}
			hint={m.form_password_hint()}
			error={has('password-short')}
		>
			{#snippet children({ id, describedBy, invalid })}
				<input
					{id}
					name="password"
					type="password"
					class={input}
					autocomplete="new-password"
					minlength="10"
					required
					aria-describedby={describedBy}
					aria-invalid={invalid}
				/>
			{/snippet}
		</Field>
		<Field
			id="timeZone"
			label={m.form_time_zone()}
			hint={m.form_time_zone_hint()}
			error={has('time-zone-invalid')}
		>
			{#snippet children({ id, describedBy, invalid })}
				<select
					{id}
					name="timeZone"
					class={input}
					bind:value={timeZone}
					aria-describedby={describedBy}
					aria-invalid={invalid}
				>
					{#each zones as tz (tz)}
						<option value={tz}>{tz.replaceAll('_', ' ')}</option>
					{/each}
				</select>
			{/snippet}
		</Field>
		<button type="submit" class="{primaryButton} self-start">{m.signup_submit()}</button>
	</form>

	<a href={signinHref} class="text-ink-accent">{m.signup_have_account()}</a>
</main>
