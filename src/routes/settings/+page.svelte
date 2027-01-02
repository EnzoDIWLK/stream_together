<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import Field from '#lib/ui/Field.svelte';
	import { card, input, primaryButton, secondaryButton } from '#lib/ui/styles.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const profile = $derived(form && 'profile' in form ? form.profile : null);
	const password = $derived(form && 'password' in form ? form.password : null);
	const remove = $derived(form && 'remove' in form ? form.remove : null);
	const upload = $derived(form && 'upload' in form ? form.upload : null);
	const imported = $derived(form && 'imported' in form ? form.imported : null);
	const uploadError = $derived(
		upload?.problem === 'missing'
			? m.settings_upload_missing()
			: upload?.problem === 'large'
				? m.settings_upload_large()
				: upload?.problem === 'invalid'
					? m.settings_upload_invalid()
					: null
	);

	// The official list misses some names devices use, so the saved zone is always offered.
	const zones = $derived(
		data.timeZones.includes(data.me.timeZone)
			? data.timeZones
			: [data.me.timeZone, ...data.timeZones]
	);
	let timeZone = $state('');
	onMount(() => {
		timeZone ||= data.me.timeZone;
	});
	$effect(() => {
		if (profile?.timeZone) timeZone = profile.timeZone;
	});

	const profileError = (e: 'name-missing' | 'time-zone-invalid') =>
		profile?.errors.includes(e)
			? e === 'name-missing'
				? m.error_name_missing()
				: m.error_time_zone_invalid()
			: null;
	const passwordError = $derived(
		password?.problem === 'current-wrong'
			? m.settings_password_wrong()
			: password?.problem === 'limited'
				? m.settings_limited()
				: null
	);
	const deleteError = $derived(
		remove?.problem === 'wrong'
			? m.settings_delete_wrong()
			: remove?.problem === 'limited'
				? m.settings_limited()
				: null
	);
	const keep =
		() =>
		() =>
		({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) =>
			update({ reset: false });
</script>

<svelte:head><title>{m.settings_title()}</title></svelte:head>

<main class="mx-auto flex max-w-2xl flex-col gap-8 px-5 pt-6 pb-24 sm:px-10">
	<h1 class="text-display-l">
		{m.settings_title()}
	</h1>

	<form method="POST" action="?/profile" class={card} {@attach enhance(keep())} novalidate>
		<h2 class="m-0 text-heading-m">{m.settings_profile_title()}</h2>
		<Field
			id="name"
			label={m.form_name()}
			hint={data.partnerName
				? m.settings_name_hint_partner({ name: data.partnerName })
				: m.form_name_hint()}
			error={profileError('name-missing')}
		>
			{#snippet children({ id, describedBy, invalid })}
				<input
					{id}
					name="name"
					class={input}
					value={profile?.name ?? data.me.name}
					autocomplete="given-name"
					maxlength="40"
					required
					aria-describedby={describedBy}
					aria-invalid={invalid}
				/>
			{/snippet}
		</Field>
		<Field id="email" label={m.settings_email_label()} hint={m.settings_email_hint()}>
			{#snippet children({ id, describedBy })}
				<input
					{id}
					class="{input} text-ink-2"
					value={data.me.email}
					readonly
					aria-describedby={describedBy}
				/>
			{/snippet}
		</Field>
		<Field
			id="timeZone"
			label={m.form_time_zone()}
			hint={m.form_time_zone_hint()}
			error={profileError('time-zone-invalid')}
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
		<div class="flex flex-wrap items-center gap-4">
			<button type="submit" class={primaryButton}>{m.settings_profile_save()}</button>
			{#if form && 'profileSaved' in form}
				<p class="m-0 text-ink-success" role="status">{m.settings_profile_saved()}</p>
			{/if}
		</div>
	</form>

	<form method="POST" action="?/sky" class={card} {@attach enhance(keep())}>
		<h2 class="m-0 text-heading-m">{m.settings_sky_title()}</h2>
		<p class="m-0 text-body-m text-ink-2">{m.settings_sky_hint()}</p>
		<fieldset class="m-0 flex flex-col gap-3 border-0 p-0">
			<legend class="sr-only">{m.settings_sky_title()}</legend>
			<label class="flex items-start gap-3">
				<input
					type="radio"
					name="sky"
					value="simple"
					class="mt-1.5"
					checked={data.sky !== 'real'}
				/>
				<span class="flex flex-col">
					<span class="text-label-m">{m.settings_sky_simple()}</span>
					<span class="text-body-s text-ink-3">{m.settings_sky_simple_hint()}</span>
				</span>
			</label>
			<label class="flex items-start gap-3">
				<input type="radio" name="sky" value="real" class="mt-1.5" checked={data.sky === 'real'} />
				<span class="flex flex-col">
					<span class="text-label-m">{m.settings_sky_real()}</span>
					<span class="text-body-s text-ink-3">{m.settings_sky_real_hint()}</span>
				</span>
			</label>
		</fieldset>
		<div class="flex flex-wrap items-center gap-4">
			<button type="submit" class={secondaryButton}>{m.settings_sky_save()}</button>
			{#if form && 'skySaved' in form}
				<p class="m-0 text-ink-success" role="status">{m.settings_sky_saved()}</p>
			{/if}
		</div>
	</form>

	<form method="POST" action="?/password" class={card} {@attach enhance()} novalidate>
		<h2 class="m-0 text-heading-m">{m.settings_password_title()}</h2>
		<Field id="current" label={m.settings_password_current()} error={passwordError}>
			{#snippet children({ id, describedBy, invalid })}
				<input
					{id}
					name="current"
					type="password"
					class={input}
					autocomplete="current-password"
					required
					aria-describedby={describedBy}
					aria-invalid={invalid}
				/>
			{/snippet}
		</Field>
		<Field
			id="next"
			label={m.settings_password_new()}
			hint={m.form_password_hint()}
			error={password?.problem === 'password-short' ? m.error_password_short() : null}
		>
			{#snippet children({ id, describedBy, invalid })}
				<input
					{id}
					name="next"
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
		<div class="flex flex-col items-start gap-3">
			<button type="submit" class={secondaryButton}>{m.settings_password_save()}</button>
			{#if form && 'passwordSaved' in form}
				<p class="m-0 text-ink-success" role="status">{m.settings_password_saved()}</p>
			{/if}
		</div>
	</form>

	<section class={card} aria-labelledby="data-title">
		<h2 id="data-title" class="m-0 text-heading-m">{m.settings_data_title()}</h2>
		<p class="m-0 text-ink-2">{m.settings_data_hint()}</p>
		<a
			href={resolve('/settings/export')}
			download
			class="{secondaryButton} self-start"
			data-sveltekit-reload
		>
			{m.settings_data_download()}
		</a>
		<form
			method="POST"
			action="?/import"
			enctype="multipart/form-data"
			{@attach enhance()}
			class="flex flex-col gap-3 border-t border-line pt-5"
			novalidate
		>
			<Field
				id="data-file"
				label={m.settings_upload_label()}
				hint={m.settings_upload_hint()}
				error={uploadError}
			>
				{#snippet children({ id, describedBy, invalid })}
					<input
						{id}
						name="file"
						type="file"
						accept="application/json,.json"
						required
						class="block w-full text-ink-2 file:mr-4 file:min-h-11 file:cursor-pointer file:rounded-full file:border-[1.5px] file:border-line-strong file:bg-surface file:px-5 file:font-semibold file:text-ink"
						aria-describedby={describedBy}
						aria-invalid={invalid}
					/>
				{/snippet}
			</Field>
			<button type="submit" class="{secondaryButton} self-start">
				{m.settings_upload_submit()}
			</button>
			{#if imported}
				<p class="m-0 text-ink-success" role="status">
					{m.settings_upload_done({
						plans: imported.plansAdded,
						films: imported.filmsAdded,
						skipped: imported.skipped
					})}
				</p>
			{/if}
		</form>
	</section>

	<form
		method="POST"
		action="?/delete"
		{@attach enhance()}
		class="flex flex-col gap-5 rounded-2xl border-2 border-[var(--color-border-error)] p-6 sm:p-8"
		novalidate
	>
		<h2 class="m-0 text-heading-m">{m.settings_delete_title()}</h2>
		<p class="m-0 text-ink-2">
			{data.partnerName
				? m.settings_delete_hint_partner({ name: data.partnerName })
				: m.settings_delete_hint_alone()}
		</p>
		<Field id="delete-password" label={m.settings_delete_password()} error={deleteError}>
			{#snippet children({ id, describedBy, invalid })}
				<input
					{id}
					name="password"
					type="password"
					class={input}
					autocomplete="current-password"
					required
					aria-describedby={describedBy}
					aria-invalid={invalid}
				/>
			{/snippet}
		</Field>
		<button
			type="submit"
			class="inline-flex min-h-13 items-center justify-center self-start rounded-full bg-[var(--color-text-error)] px-6 font-semibold text-page"
		>
			{m.settings_delete_submit()}
		</button>
	</form>
</main>
