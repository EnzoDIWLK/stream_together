import { expect, test } from '@playwright/test';

test('two people in the same room see each other', async ({ browser }) => {
	const code = `e2e-${Date.now()}`;
	const enzo = await (await browser.newContext()).newPage();
	const lin = await (await browser.newContext()).newPage();

	await enzo.goto(`/room/${code}`);
	await enzo.getByLabel('Your name').fill('Enzo');
	await enzo.getByRole('button', { name: 'Enter the room' }).click();
	await expect(enzo.getByText('Waiting for your partner to join')).toBeVisible();

	await lin.goto(`/room/${code}`);
	await lin.getByLabel('Your name').fill('Lin');
	await lin.getByRole('button', { name: 'Enter the room' }).click();

	await expect(lin.getByText('Enzo is here')).toBeVisible();
	await expect(enzo.getByText('Lin is here')).toBeVisible();
});

test('the room page lets you start a new room', async ({ page }) => {
	await page.goto('/room');
	await page.getByRole('button', { name: 'Start a new room' }).click();
	await expect(page).toHaveURL(/\/room\/[a-z]+-[a-z]+-[a-z2-9]{8}$/);
});
