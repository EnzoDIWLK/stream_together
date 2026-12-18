import { expect, test } from '@playwright/test';
import { couple } from '../e2e-helpers';

test('changing my name shows it to my partner', async ({ browser }) => {
	const { enzo, lin } = await couple(browser);
	await lin.goto('/space');
	await enzo.goto('/settings');
	await enzo.getByLabel('Your first name').fill('Enzo D');
	await enzo.getByRole('button', { name: 'Save profile' }).click();
	await expect(enzo.getByText('Profile saved.')).toBeVisible();
	await expect(lin.getByText('You and Enzo D share this space.')).toBeVisible();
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
	const response = await enzo.request.get('/settings/export');
	expect(response.status()).toBe(200);
	const data = (await response.json()) as {
		account: { name: string };
		space: { partner: { name: string } };
	};
	expect(data.account.name).toBe('Enzo');
	expect(data.space.partner.name).toBe('Lin');
});

test('deleting my account leaves my partner their space', async ({ browser }) => {
	const { enzo, lin } = await couple(browser);
	await lin.goto('/space');
	await enzo.goto('/settings');
	await enzo.getByLabel('Your password, to confirm').fill('long enough secret');
	await enzo.getByRole('button', { name: 'Delete my account' }).click();
	await expect(enzo.getByText('Your account was deleted.')).toBeVisible();
	await expect(lin.getByText('Waiting for your partner').first()).toBeVisible();
});
