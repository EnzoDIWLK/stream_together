/** The invite code from what someone pasted: a full invite link or the code alone. */
export function parseInviteCode(input: string): string | null {
	const text = input.trim();
	let candidate = text;
	try {
		const url = new URL(text);
		const parts = url.pathname.split('/').filter(Boolean);
		candidate = parts.at(-2) === 'join' ? (parts.at(-1) ?? '') : '';
	} catch {
		// Not a link: maybe the code alone.
	}
	return /^[A-Za-z0-9_-]{10,40}$/.test(candidate) ? candidate : null;
}
