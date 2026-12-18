import { onMount } from 'svelte';
import { invalidateAll } from '$app/navigation';

/**
 * Keeps a page of the space up to date: when either partner changes something, the page
 * reloads its data (not the page). Catches up after a dropped connection or a hidden tab.
 * Call during component setup.
 */
export function liveSpaceUpdates() {
	onMount(() => {
		let pending: ReturnType<typeof setTimeout> | undefined;
		const refresh = () => {
			clearTimeout(pending);
			pending = setTimeout(() => void invalidateAll(), 150);
		};
		const events = new EventSource('/space/events');
		let dropped = false;
		events.addEventListener('message', refresh);
		events.addEventListener('error', () => (dropped = true));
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
}
