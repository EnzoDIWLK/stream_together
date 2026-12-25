import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { copyFile, rename, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Db } from './db';
import { checkUpload, mediaDir, recordFilm, type Film, type UploadProblem } from './films';
import { newId } from './tokens';

/**
 * The inbox: a folder on the server where an admin copies films with rsync, scp or an SFTP app
 * (which resume on their own and are the most reliable way to send big files). The admin page
 * lists what's there and adds a film to the library in one click.
 */

/** FILM_INBOX_PATH, or an "inbox" folder inside the media folder. */
export function inboxDir(): string {
	const dir = process.env.FILM_INBOX_PATH ?? join(mediaDir(), 'inbox');
	mkdirSync(dir, { recursive: true });
	return dir;
}

/** A file changed this recently may still be arriving (scp writes under its final name). */
const SETTLE_MS = 60 * 1000;
const VIDEO = /\.(mp4|m4v|webm|mov|mkv)$/i;

export interface InboxFile {
	name: string;
	size: number;
	/** Still being copied: changed less than a minute ago. */
	arriving: boolean;
}

export function inboxFiles(now = Date.now()): InboxFile[] {
	const dir = inboxDir();
	const files: InboxFile[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		// Hidden files are other tools' work in progress (rsync's .name.XXXXXX).
		if (!entry.isFile() || entry.name.startsWith('.') || !VIDEO.test(entry.name)) continue;
		try {
			const stat = statSync(join(dir, entry.name));
			files.push({
				name: entry.name,
				size: stat.size,
				arriving: now - stat.mtimeMs < SETTLE_MS
			});
		} catch {
			// Moved meanwhile.
		}
	}
	return files.sort((a, b) => a.name.localeCompare(b.name));
}

/** Moves a file from the inbox into the library. */
export async function importFromInbox(
	db: Db,
	input: { name: string; title: string; userId: string },
	now = Date.now()
): Promise<Film | { problem: UploadProblem | 'arriving' }> {
	const found = inboxFiles(now).find((f) => f.name === input.name && f.name === basename(f.name));
	if (!found) return { problem: 'gone' };
	if (found.arriving) return { problem: 'arriving' };
	const check = checkUpload(
		db,
		{ filename: found.name, size: found.size, title: input.title, coupleId: null },
		now
	);
	if (!check.ok) return { problem: check.problem };

	const id = newId();
	const file = `${id}${check.ext}`;
	const from = join(inboxDir(), found.name);
	const to = join(mediaDir(), file);
	try {
		await rename(from, to);
	} catch (e) {
		// The inbox is often its own mounted folder: copy across, then remove the original.
		if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
		const partial = `${to}.part`;
		try {
			await copyFile(from, partial);
		} catch (err) {
			await rm(partial, { force: true });
			throw err;
		}
		if (statSync(partial).size !== found.size) {
			await rm(partial, { force: true });
			return { problem: 'arriving' };
		}
		await rename(partial, to);
		// Can fail if the folder isn't writable for the site; the film is added anyway.
		await rm(from, { force: true }).catch(() => undefined);
	}
	return recordFilm(
		db,
		{
			id,
			file,
			size: found.size,
			mime: check.mime,
			title: check.title,
			coupleId: null,
			userId: input.userId
		},
		now
	);
}
