import { expect, test } from '@playwright/test';
import { couple } from '../e2e-helpers';

test('plans, the visit countdown and the watch list are shared by both', async ({ browser }) => {
	const { enzo, vicky } = await couple(browser);

	await vicky.getByRole('button', { name: 'Add a plan' }).first().click();
	await vicky.getByLabel('Kind').selectOption('visit');
	await vicky.getByLabel('What').fill('Vicky lands in Toulouse');
	await vicky.getByLabel('When').fill('2030-01-24T15:40');
	await vicky.getByRole('button', { name: 'Add plan' }).click();
	await expect(vicky.getByText('Vicky lands in Toulouse on', { exact: false })).toBeVisible();

	await vicky.getByLabel('Film to watch').fill('In the Mood for Love');
	await vicky.getByRole('button', { name: 'Add film' }).click();
	await expect(vicky.getByText('In the Mood for Love')).toBeVisible();

	await enzo.goto('/space');
	await expect(enzo.getByText('Vicky lands in Toulouse on', { exact: false })).toBeVisible();
	await expect(enzo.getByText('Added by Vicky').first()).toBeVisible();
	await enzo.getByRole('button', { name: 'Mark In the Mood for Love as watched' }).click();
	// Watched films leave the home card and move to the history on the watch list page.
	await expect(
		enzo.getByRole('button', { name: 'Mark In the Mood for Love as watched' })
	).toHaveCount(0);
	await enzo.goto('/space/watchlist');
	await expect(
		enzo.getByRole('region', { name: 'Watched together' }).getByText('In the Mood for Love')
	).toBeVisible();
	await enzo.goto('/space');

	await enzo.getByRole('button', { name: 'Remove Vicky lands in Toulouse' }).click();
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
	const { enzo, vicky } = await couple(browser);
	await enzo.goto('/space');
	await expect(enzo.getByText('No visit planned yet', { exact: false })).toBeVisible();
	// Let Enzo's page open its live-update stream.
	await enzo.waitForTimeout(500);

	await vicky.getByRole('button', { name: 'Plan a visit' }).click();
	await vicky.getByLabel('What').fill('Vicky lands in Toulouse');
	await vicky.getByLabel('When').fill('2030-01-24T15:40');
	await vicky.getByRole('button', { name: 'Add plan' }).click();
	// Wait for the plan dialog to close before using the rest of the page.
	await expect(vicky.getByText('Vicky lands in Toulouse on', { exact: false })).toBeVisible();
	await vicky.getByLabel('Film to watch').fill('Spirited Away');
	await vicky.getByRole('button', { name: 'Add film' }).click();

	// No reload on Enzo's side.
	await expect(enzo.getByText('Vicky lands in Toulouse on', { exact: false })).toBeVisible();
	await expect(enzo.getByText('Spirited Away')).toBeVisible();
});
