<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import { input, primaryButton, secondaryButton } from '#lib/ui/styles.js';
	import { formatBytes } from './format';
	import { browserStore, httpTransport, sendFilm, uploadKey, type SavedUpload } from './resumable';

	/**
	 * Uploads a film to the server in pieces, several at once. A piece that fails is sent
	 * again; if the connection drops or the page closes, the upload continues later from where
	 * it stopped (choosing the same file again).
	 */
	interface Props {
		scope: 'library' | 'space';
		id: string;
		submitLabel: string;
		onDone?: () => void;
	}
	let { scope, id, submitLabel, onDone }: Props = $props();

	let file = $state<File | null>(null);
	let title = $state('');
	/** 0–1 while sending. */
	let progress = $state<number | null>(null);
	/** Stopped part-way, with what was sent kept on the server. */
	let paused = $state(false);
	let problem = $state<string | null>(null);
	/** Unfinished uploads from an earlier visit. */
	let pending = $state<Array<[string, SavedUpload]>>([]);
	let resumeFrom = $state<number | null>(null);
	let controller: AbortController | null = null;

	const problems: Record<string, () => string> = {
		type: m.upload_problem_type,
		'too-large': m.upload_problem_large,
		quota: m.upload_problem_quota,
		empty: m.upload_problem_empty,
		title: m.upload_problem_title,
		incomplete: m.upload_problem_incomplete,
		offline: m.upload_problem_offline,
		corrupt: m.upload_problem_offline,
		gone: m.upload_problem_gone
	};

	const refreshPending = () => {
		pending = browserStore.list().filter(([, saved]) => saved.scope === scope);
	};
	onMount(refreshPending);

	function pick(event: Event) {
		file = (event.currentTarget as HTMLInputElement).files?.[0] ?? null;
		problem = null;
		paused = false;
		resumeFrom = null;
		if (!file) return;
		const saved = browserStore.get(uploadKey(scope, file));
		if (saved) {
			resumeFrom = saved.percent;
			title = saved.title;
		} else if (!title) {
			title = file.name.replace(/\.[^.]+$/, '').replace(/[._]+/g, ' ');
		}
	}

	async function send() {
		if (!file) {
			problem = m.upload_problem_empty();
			return;
		}
		const sending = file;
		controller = new AbortController();
		problem = null;
		paused = false;
		progress = (resumeFrom ?? 0) / 100;
		const result = await sendFilm({
			file: sending,
			scope,
			title,
			transport: httpTransport,
			store: browserStore,
			signal: controller.signal,
			onProgress: (sent, total) => (progress = total ? sent / total : 0)
		});
		controller = null;
		refreshPending();
		if (result.ok) {
			progress = null;
			file = null;
			title = '';
			resumeFrom = null;
			(document.getElementById(`${id}-file`) as HTMLInputElement | null)?.form?.reset();
			onDone?.();
			return;
		}
		if (result.resumable) {
			paused = true;
			resumeFrom = Math.floor((progress ?? 0) * 100);
			if (result.problem !== 'cancelled')
				problem = (problems[result.problem] ?? m.upload_problem_offline)();
		} else {
			progress = null;
			resumeFrom = null;
			problem = (problems[result.problem] ?? m.upload_problem_incomplete)();
		}
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void send();
	}

	/** Stops sending; what was sent stays on the server so Continue picks it up. */
	function stop() {
		controller?.abort();
	}

	async function discard(key: string, saved: SavedUpload) {
		browserStore.remove(key);
		await httpTransport.cancel(saved.id);
		if (file && uploadKey(scope, file) === key) {
			progress = null;
			paused = false;
			resumeFrom = null;
			problem = null;
		}
		refreshPending();
	}

	function discardCurrent() {
		if (!file) return;
		const key = uploadKey(scope, file);
		const saved = browserStore.get(key);
		if (saved) void discard(key, saved);
		else {
			progress = null;
			paused = false;
		}
	}

	const sending = $derived(progress !== null && !paused);
	const otherPending = $derived(pending.filter(([key]) => !file || key !== uploadKey(scope, file)));
</script>

<form class="flex flex-col gap-3" onsubmit={submit} novalidate>
	{#each otherPending as [key, saved] (key)}
		<div class="flex flex-col gap-2 rounded-md border border-line bg-page p-3" role="status">
			<p class="m-0 text-body-s text-ink-2">
				{m.upload_pending({ name: saved.name, percent: saved.percent })}
			</p>
			<button
				type="button"
				class="self-start text-label-s text-ink-error underline underline-offset-2"
				onclick={() => void discard(key, saved)}
			>
				{m.upload_discard()}
			</button>
		</div>
	{/each}
	<div class="flex flex-col gap-2">
		<label for="{id}-file" class="text-label-s">{m.upload_file_label()}</label>
		<input
			id="{id}-file"
			type="file"
			accept=".mp4,.m4v,.webm,.mov,.mkv,video/*"
			class="text-body-s text-ink-2 file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border-[1.5px] file:border-line-strong file:bg-surface file:px-4 file:font-semibold file:text-ink"
			onchange={pick}
			disabled={progress !== null}
		/>
		<p class="m-0 text-body-s text-ink-3">{m.upload_file_hint()}</p>
		{#if resumeFrom !== null && progress === null}
			<p class="m-0 text-body-s text-ink-2">{m.upload_resuming({ percent: resumeFrom })}</p>
		{/if}
	</div>
	<div class="flex flex-col gap-2">
		<label for="{id}-title" class="text-label-s">{m.upload_title_label()}</label>
		<input
			id="{id}-title"
			class={input}
			bind:value={title}
			maxlength="120"
			disabled={progress !== null}
		/>
	</div>
	{#if progress !== null && file}
		<div class="flex flex-col gap-1.5" role="status">
			<progress class="h-2 w-full accent-[var(--color-bg-highlight)]" value={progress} max="1"
			></progress>
			<span class="text-body-s text-ink-2">
				{paused
					? m.upload_paused({ percent: Math.floor(progress * 100) })
					: m.upload_progress({
							percent: Math.floor(progress * 100),
							done: formatBytes(file.size * progress),
							total: formatBytes(file.size)
						})}
			</span>
		</div>
	{/if}
	{#if problem}
		<p class="m-0 text-body-s text-ink-error" role="alert">{problem}</p>
	{/if}
	<div class="flex flex-wrap gap-3">
		{#if sending}
			<button type="button" class={secondaryButton} onclick={stop}>{m.upload_cancel()}</button>
		{:else if paused}
			<button type="submit" class={primaryButton}>{m.upload_continue()}</button>
			<button type="button" class={secondaryButton} onclick={discardCurrent}>
				{m.upload_discard()}
			</button>
		{:else}
			<button type="submit" class={primaryButton}>{submitLabel}</button>
		{/if}
	</div>
</form>
