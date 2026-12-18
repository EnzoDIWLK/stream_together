import { expect, test } from '@playwright/test';
import { couple, signUp } from '../e2e-helpers';

test('the two people of a space meet in their movie room', async ({ browser }) => {
	const { enzo, lin } = await couple(browser);
	await enzo.goto('/room');
	await expect(enzo).toHaveURL(/\/room\/[a-z]+-[a-z]+-[a-z2-9]{8}$/);
	await lin.goto('/room');
	await expect(lin).toHaveURL(enzo.url());
	await expect(lin.getByText('Enzo is here')).toBeVisible();
	await expect(enzo.getByText('Lin is here')).toBeVisible();
});

test('someone else cannot open the room, even with its link', async ({ browser }) => {
	const { enzo } = await couple(browser);
	await enzo.goto('/room');
	const roomUrl = enzo.url();
	const stranger = await signUp(browser, 'Sam', `sam-${Date.now()}@example.com`);
	await stranger.goto(roomUrl);
	await expect(
		stranger.getByText('This movie room belongs to another space.', { exact: false })
	).toBeVisible();
	const ticket = await stranger.request.get(`${new URL(roomUrl).pathname}/ticket`);
	expect(ticket.status()).toBe(403);
});

test('signed-out visitors are sent to sign in', async ({ page }) => {
	await page.goto('/room');
	await expect(page).toHaveURL(/\/signin\?next=%2Froom$/);
});

test('the video call works both ways and ends for both (fake camera)', async ({
	browser,
	browserName
}) => {
	test.skip(browserName !== 'chromium', 'Fake camera flags are Chromium-only');
	test.setTimeout(120_000);
	const { enzo, lin } = await couple(browser);
	await enzo.goto('/room');
	await lin.goto('/room');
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
			{
				timeout: 20_000
			}
		)
		.toBeGreaterThan(0);

	// Receiving only, Lin still sees the button to turn her own camera on.
	await lin.getByRole('button', { name: 'Start video call' }).click();
	await expect(lin.getByRole('button', { name: 'End call' })).toBeVisible();
	await expect(enzo.locator('figcaption', { hasText: 'Lin' })).toBeVisible({ timeout: 20_000 });

	await enzo.getByRole('button', { name: 'End call' }).click();
	await expect(lin.getByText('Enzo ended the call')).toBeVisible();
	await expect(lin.getByRole('button', { name: 'Start video call' })).toBeVisible();
	await expect(lin.locator('figure video')).toHaveCount(0);
});
