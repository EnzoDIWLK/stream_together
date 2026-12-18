import { expect, test } from '@playwright/test';

test('home page shows the headline and both clocks', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Two clocks, one couch.');
	// The two window clocks of the hero.
	await expect(page.getByText('You, Toulouse')).toBeVisible();
	await expect(page.getByText('Vicky, Beijing')).toBeVisible();
});

test('Chinese version is available', async ({ page }) => {
	await page.goto('/zh');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('两个时钟，一张沙发。');
});
