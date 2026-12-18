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

test('the video call reaches the partner (fake camera)', async ({ browser, browserName }) => {
	test.skip(browserName !== 'chromium', 'Fake camera flags are Chromium-only');
	test.setTimeout(90_000);
	const code = `call-${Date.now()}`;
	const contextOptions = { permissions: ['camera', 'microphone'] };
	const enzo = await (await browser.newContext(contextOptions)).newPage();
	const lin = await (await browser.newContext(contextOptions)).newPage();

	for (const [page, name] of [
		[enzo, 'Enzo'],
		[lin, 'Lin']
	] as const) {
		await page.goto(`/room/${code}`);
		await page.getByLabel('Your name').fill(name);
		await page.getByRole('button', { name: 'Enter the room' }).click();
	}
	await expect(enzo.getByText('Lin is here')).toBeVisible();

	await enzo.getByRole('button', { name: 'Start video call' }).click();
	await expect(enzo.getByRole('button', { name: 'End call' })).toBeVisible();

	// Lin hasn't turned her camera on, but Enzo's picture reaches her.
	await expect(lin.locator('figcaption', { hasText: 'Enzo' })).toBeVisible({ timeout: 20_000 });
	await expect
		.poll(
			() =>
				lin
					.locator('figure video')
					.first()
					.evaluate((v: HTMLVideoElement) => v.videoWidth),
			{ timeout: 20_000 }
		)
		.toBeGreaterThan(0);

	// Receiving only, Lin still sees the button to turn her own camera on.
	// Then she joins with her camera, and Enzo hangs up: the call ends on both sides.
	await lin.getByRole('button', { name: 'Start video call' }).click();
	await expect(lin.getByRole('button', { name: 'End call' })).toBeVisible();
	// Lin's picture now reaches Enzo too.
	await expect(enzo.locator('figcaption', { hasText: 'Lin' })).toBeVisible({ timeout: 20_000 });
	await enzo.getByRole('button', { name: 'End call' }).click();
	await expect(lin.getByText('Enzo ended the call')).toBeVisible();
	await expect(lin.getByRole('button', { name: 'Start video call' })).toBeVisible();
	await expect(lin.locator('figure video')).toHaveCount(0);
});
