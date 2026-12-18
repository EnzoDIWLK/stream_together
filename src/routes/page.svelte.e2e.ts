import { expect, test } from '@playwright/test';

test('home page shows the headline and both clocks', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Two clocks, one couch.');
	await expect(page.getByText('Toulouse')).toBeVisible();
	await expect(page.getByText('Beijing')).toBeVisible();
});

test('Chinese version is available', async ({ page }) => {
	await page.goto('/zh');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('两个时钟，一张沙发。');
});
