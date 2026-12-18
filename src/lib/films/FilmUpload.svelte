<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { input, primaryButton, secondaryButton } from '#lib/ui/styles.js';
	import { formatBytes } from './format';

	/**
	 * Uploads a film file straight to the server with a progress bar. The file is sent as it
	 * is (not as a form), so even a large film never has to fit in memory.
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
	let progress = $state<number | null>(null);
	let problem = $state<string | null>(null);
	let request: XMLHttpRequest | null = null;

	const problems: Record<string, () => string> = {
		type: m.upload_problem_type,
		'too-large': m.upload_problem_large,
		quota: m.upload_problem_quota,
		empty: m.upload_problem_empty,
		title: m.upload_problem_title,
		incomplete: m.upload_problem_incomplete
	};

	function pick(event: Event) {
		file = (event.currentTarget as HTMLInputElement).files?.[0] ?? null;
		problem = null;
		if (file && !title) title = file.name.replace(/\.[^.]+$/, '').replace(/[._]+/g, ' ');
	}

	function upload(event: SubmitEvent) {
		event.preventDefault();
		if (!file) {
			problem = m.upload_problem_empty();
			return;
		}
		const query = new URLSearchParams({ scope, title, name: file.name });
		const xhr = new XMLHttpRequest();
		request = xhr;
		xhr.open('POST', `/films?${query.toString()}`);
		xhr.setRequestHeader('content-type', file.type || 'application/octet-stream');
		xhr.upload.onprogress = (e) => {
			if (e.lengthComputable) progress = e.loaded / e.total;
		};
		xhr.onload = () => {
			request = null;
			progress = null;
			if (xhr.status === 201) {
				file = null;
				title = '';
				(document.getElementById(`${id}-file`) as HTMLInputElement | null)?.form?.reset();
				onDone?.();
				return;
			}
			let code = 'incomplete';
			try {
				code = (JSON.parse(xhr.responseText) as { problem?: string }).problem ?? code;
			} catch {
				// Not JSON: keep the generic message.
			}
			problem = (problems[code] ?? m.upload_problem_incomplete)();
		};
		xhr.onerror = () => {
			request = null;
			progress = null;
			problem = m.upload_problem_incomplete();
		};
		problem = null;
		progress = 0;
		xhr.send(file);
	}

	function cancel() {
		request?.abort();
		request = null;
		progress = null;
	}
</script>

<form class="flex flex-col gap-3" onsubmit={upload} novalidate>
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
				{m.upload_progress({
					percent: Math.round(progress * 100),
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
		{#if progress === null}
			<button type="submit" class={primaryButton}>{submitLabel}</button>
		{:else}
			<button type="button" class={secondaryButton} onclick={cancel}>{m.upload_cancel()}</button>
		{/if}
	</div>
</form>
