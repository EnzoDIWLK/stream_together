/**
 * Subtitles each person opens for themselves (French on one side, Chinese on the other).
 * Browsers only read WebVTT, so SubRip (.srt) files are converted first.
 */

/** Converts SubRip text to WebVTT; WebVTT text is returned as it is. */
export function toWebVtt(text: string): string {
	const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
	if (/^WEBVTT/.test(clean)) return clean;
	const body = clean
		.split(/\n{2,}/)
		.map((block) => block.trim())
		.filter(Boolean)
		.map((block) => {
			const lines = block.split('\n');
			// Drop the cue number SubRip puts above each time line.
			if (/^\d+$/.test(lines[0] ?? '') && lines[1]?.includes('-->')) lines.shift();
			// SubRip writes 00:01:02,500; WebVTT wants 00:01:02.500.
			if (lines[0]?.includes('-->'))
				lines[0] = lines[0].replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
			return lines.join('\n');
		})
		.join('\n\n');
	return `WEBVTT\n\n${body}\n`;
}

/** Reads a subtitle file and returns a blob: URL for a <track>, or null when it isn't subtitles. */
export async function subtitleUrl(file: File): Promise<string | null> {
	if (file.size > 5 * 1024 * 1024) return null;
	const vtt = toWebVtt(await file.text());
	if (!vtt.includes('-->')) return null;
	return URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
}
