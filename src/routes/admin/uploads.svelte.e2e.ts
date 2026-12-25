import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { signUp } from '../e2e-helpers';

// Pieces are 64 KB in the tests (UPLOAD_CHUNK_KB in playwright.config.ts).
const PIECE = 64 * 1024;

/** A film file on disk: choosing it again gives the same name, size and date. */
function filmOnDisk(name: string, pieces: number): string {
	const path = join(mkdtempSync(join(tmpdir(), 'gcj-e2e-')), name);
	writeFileSync(path, Buffer.alloc(pieces * PIECE + 1000, 9));
	return path;
}

const pieceUrl = /\/films\/uploads\/[^/]+\/(\d+)$/;

// One admin account for the whole file (an email can only sign up once).
test.describe.configure({ mode: 'serial' });
let admin: Page;
test.beforeAll(async ({ browser }) => {
	admin = await signUp(browser, 'Admin', 'uploads-admin@example.com');
});

test('an upload carries on by itself when a piece fails on the way', async () => {
	await admin.goto('/admin');
	let failed = false;
	await admin.route(pieceUrl, async (route) => {
		if (!failed && route.request().url().endsWith('/1')) {
			failed = true;
			await route.abort('connectionreset');
		} else {
			await route.continue();
		}
	});
	await admin.getByLabel('Film file').setInputFiles(filmOnDisk('Shaky.mp4', 3));
	await admin.getByRole('button', { name: 'Upload to the library' }).click();
	await expect(admin.getByText('Shaky', { exact: true })).toBeVisible();
	expect(failed).toBe(true);
});

test('an interrupted upload continues after a reload, without sending pieces again', async () => {
	await admin.goto('/admin');
	const file = filmOnDisk('Long_Night.mp4', 4);
	// Pieces 0 and 1 arrive; the others fail, as if the connection died.
	await admin.route(pieceUrl, async (route) => {
		const index = Number(pieceUrl.exec(route.request().url())?.[1]);
		if (index < 2) await route.continue();
		else await route.abort('internetdisconnected');
	});
	await admin.getByLabel('Film file').setInputFiles(file);
	await admin.getByRole('button', { name: 'Upload to the library' }).click();
	await expect(admin.getByText(/^(3[0-9]|4[0-9])% /)).toBeVisible();

	await admin.reload();
	await admin.unrouteAll();
	await expect(admin.getByText("“Long_Night.mp4” wasn't finished", { exact: false })).toBeVisible();

	const sent: number[] = [];
	admin.on('request', (request) => {
		const match = pieceUrl.exec(request.url());
		if (match && request.method() === 'PUT') sent.push(Number(match[1]));
	});
	await admin.getByLabel('Film file').setInputFiles(file);
	await expect(admin.getByText('it continues from', { exact: false })).toBeVisible();
	await admin.getByRole('button', { name: 'Upload to the library' }).click();
	await expect(admin.getByText('Long Night', { exact: true })).toBeVisible();
	expect(sent.sort()).toEqual([2, 3, 4]);
});

test('an admin adds a film copied into the inbox folder', async () => {
	const inbox = join('.e2e', 'media', 'inbox');
	mkdirSync(inbox, { recursive: true });
	const path = join(inbox, 'Copied_by_rsync.mp4');
	writeFileSync(path, Buffer.alloc(4096, 3));
	const past = new Date(Date.now() - 5 * 60 * 1000);
	utimesSync(path, past, past);

	await admin.goto('/admin');
	const inboxSection = admin.getByRole('region', { name: 'Films copied to the server' });
	await inboxSection.getByLabel('Title for Copied_by_rsync.mp4', { exact: false }).fill('Copied');
	await inboxSection.getByRole('button', { name: 'Add to the library' }).click();
	await expect(admin.getByText('“Copied” is in the library.')).toBeVisible();
	await expect(
		admin
			.locator('section', { has: admin.getByRole('heading', { name: 'In the library' }) })
			.getByText('Copied', { exact: true })
	).toBeVisible();
	await expect(inboxSection.getByText('No films in the folder.')).toBeVisible();
});
