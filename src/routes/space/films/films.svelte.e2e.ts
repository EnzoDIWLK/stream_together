import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { couple, signUp } from '../../e2e-helpers';

const FILM = 'src/routes/room/fixtures/test-film.mp4';

test('a film is downloaded outside the room, and plays there as the same file', async ({
	browser
}, info) => {
	test.setTimeout(90_000);
	const { enzo, vicky } = await couple(browser);
	for (const page of [enzo, vicky]) {
		await page.goto('/room');
		await page.getByRole('link', { name: 'Open your movie room' }).click();
	}
	await enzo.getByLabel('Film file').setInputFiles(FILM);
	await enzo.getByLabel('Title').fill('Spirited Away');
	await enzo.getByRole('button', { name: 'Send to Vicky' }).click();
	await enzo.getByRole('button', { name: 'Watch Spirited Away' }).click();
	const room = vicky.url();

	// Vicky finds it in the menu, without going through the room.
	await vicky.goto('/space');
	await vicky.getByRole('link', { name: 'Films', exact: true }).click();
	const link = vicky.getByRole('link', { name: 'Download Spirited Away' });
	const downloading = vicky.waitForEvent('download');
	await link.click();
	const download = await downloading;
	expect(download.suggestedFilename()).toBe('Spirited Away.mp4');
	const copy = info.outputPath('copy.mp4');
	await download.saveAs(copy);
	expect(readFileSync(copy).equals(readFileSync(FILM))).toBe(true);

	// An interrupted download can be resumed; a film that changed would start again.
	const href = (await link.getAttribute('href')) ?? '';
	const partial = await vicky.evaluate(async (url) => {
		const etag = (await fetch(url, { method: 'HEAD' })).headers.get('etag') ?? '';
		const get = async (ifRange: string) =>
			(await fetch(url, { headers: { range: 'bytes=100-199', 'if-range': ifRange } })).status;
		return [await get(etag), await get('"other"')];
	}, href);
	expect(partial).toEqual([206, 200]);

	// Her downloaded copy and the film Enzo streams count as the same file.
	await vicky.goto(room);
	await expect(vicky.getByText('Here: Enzo')).toBeVisible();
	// Nothing to compare until she opens a film.
	await expect(vicky.getByText('Same length', { exact: false })).toHaveCount(0);
	await vicky.locator('#film-file').setInputFiles(copy);
	await expect(vicky.getByText('Same file on both sides')).toBeVisible({ timeout: 20_000 });

	// Nobody outside their space can download it or read its fingerprint.
	const stranger = await signUp(browser, 'Zoe', `zoe-${Date.now()}@example.com`);
	const refused = await stranger.evaluate(
		async (url) => [
			(await fetch(url)).status,
			(await fetch(url.replace('?download', '/fingerprint'))).status
		],
		href
	);
	expect(refused).toEqual([404, 404]);
});
