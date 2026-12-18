import { dHash, FRAME_POSITIONS } from './fingerprint';

/**
 * Picture fingerprints of a video at FRAME_POSITIONS, read from a hidden copy of the video.
 * Returns null when the browser can't read the pixels (a link from a site that doesn't allow it)
 * or when it takes too long.
 */
export async function captureFramePrints(
	src: string,
	duration: number,
	timeoutMs = 20_000
): Promise<string[] | null> {
	const video = document.createElement('video');
	video.muted = true;
	video.playsInline = true;
	video.preload = 'auto';
	if (!src.startsWith('blob:')) video.crossOrigin = 'anonymous';

	const canvas = document.createElement('canvas');
	canvas.width = 9;
	canvas.height = 8;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return null;

	const once = (event: string) =>
		new Promise<void>((resolve, reject) => {
			video.addEventListener(event, () => resolve(), { once: true });
			video.addEventListener('error', () => reject(new Error('video error')), { once: true });
		});

	const work = (async () => {
		const loaded = once('loadeddata');
		video.src = src;
		await loaded;
		const prints: string[] = [];
		for (const fraction of FRAME_POSITIONS) {
			const seeked = once('seeked');
			video.currentTime = fraction * duration;
			await seeked;
			ctx.drawImage(video, 0, 0, 9, 8);
			prints.push(dHash(ctx.getImageData(0, 0, 9, 8).data));
		}
		return prints;
	})();

	const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
	try {
		return await Promise.race([work, timeout]);
	} catch {
		return null;
	} finally {
		video.removeAttribute('src');
		video.load();
	}
}
