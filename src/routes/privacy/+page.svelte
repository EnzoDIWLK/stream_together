<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import { m } from '#lib/paraglide/messages.js';
	import { localizeHref } from '#lib/paraglide/runtime.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const sections = [
		{
			title: m.privacy_keep_title,
			items: [
				m.privacy_keep_account,
				m.privacy_keep_space,
				m.privacy_keep_films,
				m.privacy_keep_reviews,
				m.privacy_keep_sessions,
				m.privacy_keep_cookies
			]
		},
		{
			title: m.privacy_not_title,
			items: [
				m.privacy_not_films,
				m.privacy_not_calls,
				m.privacy_not_chat,
				m.privacy_not_tracking,
				m.privacy_not_guests
			]
		}
	];
	const paragraphs = [
		[m.privacy_where_title, m.privacy_where_body],
		[m.privacy_why_title, m.privacy_why_body],
		[m.privacy_rights_title, m.privacy_rights_body]
	] as const;
</script>

<svelte:head><title>{m.privacy_title()}</title></svelte:head>

<main class="mx-auto flex max-w-[760px] flex-col gap-10 px-5 pt-6 pb-20">
	<div class="flex flex-col gap-4">
		<h1 class="m-0 text-display-l text-ink">{m.privacy_title()}</h1>
		<p class="m-0 text-body-l text-ink-2">{m.privacy_intro()}</p>
		<p class="m-0 text-body-s text-ink-3">{m.privacy_updated()}</p>
	</div>

	{#each sections as section (section.title)}
		<section class="flex flex-col gap-4">
			<h2 class="m-0 text-heading-m text-ink">{section.title()}</h2>
			<ul class="m-0 flex list-disc flex-col gap-3 pl-5 text-body-m text-ink-2 marker:text-ink-3">
				{#each section.items as item (item)}
					<li>{item()}</li>
				{/each}
			</ul>
		</section>
	{/each}

	{#each paragraphs as [title, body] (title)}
		<section class="flex flex-col gap-3">
			<h2 class="m-0 text-heading-m text-ink">{title()}</h2>
			<p class="m-0 text-body-m text-ink-2">{body()}</p>
		</section>
	{/each}

	<section class="flex flex-col gap-3 rounded-xl bg-tint p-7">
		<h2 class="m-0 text-heading-m text-ink">{m.privacy_contact_title()}</h2>
		<p class="m-0 text-body-m text-on-tint">
			{#if data.contact}
				{m.privacy_contact_body({ email: data.contact })}
			{:else}
				{m.privacy_contact_none()}
			{/if}
		</p>
		<a href={resolve(localizeHref('/settings') as Path)} class="text-label-s text-ink-accent">
			{m.privacy_settings_link()}
		</a>
	</section>
</main>
