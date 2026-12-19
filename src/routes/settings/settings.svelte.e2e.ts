import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { couple } from '../e2e-helpers';

/**
 * Downloads the data file from inside the page, with the browser's own cookies. (On
 * http://127.0.0.1 the session cookie is marked Secure, which Playwright's separate
 * request client may not send.)
 */
async function downloadData(page: Page): Promise<{ status: number; text: string }> {
	return page.evaluate(async () => {
		const response = await fetch('/settings/export');
		return { status: response.status, text: await response.text() };
	});
}

test('changing my name shows it to my partner', async ({ browser }) => {
	const { enzo, vicky } = await couple(browser);
	await vicky.goto('/space');
	await enzo.goto('/settings');
	await enzo.getByLabel('Your first name').fill('Enzo D');
	await enzo.getByRole('button', { name: 'Save profile' }).click();
	await expect(enzo.getByText('Profile saved.')).toBeVisible();
	await expect(vicky.getByText('You and Enzo D share this space.')).toBeVisible();
});

test('a wrong current password is refused', async ({ browser }) => {
	const { enzo } = await couple(browser);
	await enzo.goto('/settings');
	await enzo.getByLabel('Current password').fill('not my password');
	await enzo.getByLabel('New password').fill('a brand new secret');
	await enzo.getByRole('button', { name: 'Change password' }).click();
	await expect(enzo.getByText("That isn't your current password.")).toBeVisible();
});

test('my data downloads as JSON', async ({ browser }) => {
	const { enzo } = await couple(browser);
	const response = await downloadData(enzo);
	expect(response.status).toBe(200);
	const data = JSON.parse(response.text) as {
		account: { name: string };
		space: { partner: { name: string } };
	};
	expect(data.account.name).toBe('Enzo');
	expect(data.space.partner.name).toBe('Vicky');
});

test('deleting my account leaves my partner their space', async ({ browser }) => {
	const { enzo, vicky } = await couple(browser);
	await vicky.goto('/space');
	await enzo.goto('/settings');
	await enzo.getByLabel('Your password, to confirm').fill('long enough secret');
	await enzo.getByRole('button', { name: 'Delete my account' }).click();
	await expect(enzo.getByText('Your account was deleted.')).toBeVisible();
	await expect(vicky.getByText('Waiting for your partner').first()).toBeVisible();
});

test('a downloaded data file can be uploaded into another account', async ({ browser }) => {
	const { enzo, vicky } = await couple(browser);
	await vicky.goto('/space');
	await vicky.getByLabel('Film to watch').fill('Spirited Away');
	await vicky.getByRole('button', { name: 'Add film' }).click();
	await expect(vicky.getByText('Spirited Away')).toBeVisible();
	const file = Buffer.from((await downloadData(enzo)).text);

	const { enzo: other } = await couple(browser);
	await other.goto('/settings');
	await other.getByLabel('Upload a data file').setInputFiles({
		name: 'lamplight-data.json',
		mimeType: 'application/json',
		buffer: file
	});
	await other.getByRole('button', { name: 'Upload my data' }).click();
	await expect(other.getByText('Plans added: 0. Films added: 1.', { exact: false })).toBeVisible();
	await other.goto('/space');
	await expect(other.getByText('Spirited Away')).toBeVisible();
});

test('a file that is not a data file is refused', async ({ browser }) => {
	const { enzo } = await couple(browser);
	await enzo.goto('/settings');
	await enzo.getByLabel('Upload a data file').setInputFiles({
		name: 'notes.json',
		mimeType: 'application/json',
		buffer: Buffer.from('{"hello": "world"}')
	});
	await enzo.getByRole('button', { name: 'Upload my data' }).click();
	await expect(
		enzo.getByText("That isn't a Gongchanjuan data file.", { exact: false })
	).toBeVisible();
});
