import { expect, test } from '@playwright/test';
import { couple } from '../e2e-helpers';

test('plans, the visit countdown and the watch list are shared by both', async ({ browser }) => {
	const { enzo, lin } = await couple(browser);

	await lin.getByRole('button', { name: 'Add a plan' }).first().click();
	await lin.getByLabel('Kind').selectOption('visit');
	await lin.getByLabel('What').fill('Lin lands in Toulouse');
	await lin.getByLabel('When').fill('2030-01-24T15:40');
	await lin.getByRole('button', { name: 'Add plan' }).click();
	await expect(lin.getByText('Lin lands in Toulouse on', { exact: false })).toBeVisible();

	await lin.getByLabel('Film to watch').fill('In the Mood for Love');
	await lin.getByRole('button', { name: 'Add film' }).click();
	await expect(lin.getByText('In the Mood for Love')).toBeVisible();

	await enzo.goto('/space');
	await expect(enzo.getByText('Lin lands in Toulouse on', { exact: false })).toBeVisible();
	await expect(enzo.getByText('Added by Lin').first()).toBeVisible();
	await enzo.getByRole('button', { name: 'Mark In the Mood for Love as watched' }).click();
	await expect(
		enzo.getByRole('button', { name: 'Mark In the Mood for Love as not watched' })
	).toBeVisible();

	await enzo.getByRole('button', { name: 'Remove Lin lands in Toulouse' }).click();
	await expect(enzo.getByText('No visit planned yet', { exact: false })).toBeVisible();
});

test('a plan without a name is refused with a reason', async ({ browser }) => {
	const { enzo } = await couple(browser);
	// couple() leaves Enzo on the invite page.
	await enzo.goto('/space');
	await enzo.getByRole('button', { name: 'Add a plan' }).first().click();
	await enzo.getByLabel('When').fill('2030-01-24T15:40');
	await enzo.getByRole('button', { name: 'Add plan' }).click();
	await expect(enzo.getByText('Give the plan a name', { exact: false })).toBeVisible();
});

test("a partner's changes appear without reloading", async ({ browser }) => {
	const { enzo, lin } = await couple(browser);
	await enzo.goto('/space');
	await expect(enzo.getByText('No visit planned yet', { exact: false })).toBeVisible();
	// Let Enzo's page open its live-update stream.
	await enzo.waitForTimeout(500);

	await lin.getByRole('button', { name: 'Plan a visit' }).click();
	await lin.getByLabel('What').fill('Lin lands in Toulouse');
	await lin.getByLabel('When').fill('2030-01-24T15:40');
	await lin.getByRole('button', { name: 'Add plan' }).click();
	await lin.getByLabel('Film to watch').fill('Spirited Away');
	await lin.getByRole('button', { name: 'Add film' }).click();

	// No reload on Enzo's side.
	await expect(enzo.getByText('Lin lands in Toulouse on', { exact: false })).toBeVisible();
	await expect(enzo.getByText('Spirited Away')).toBeVisible();
});
