import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { couple, signUp } from '../e2e-helpers';

/** From the movie room page, opens the couple's private room. */
async function openPrivateRoom(page: Page) {
	await page.goto('/room');
	await page.getByRole('link', { name: 'Open your movie room' }).click();
	await expect(page).toHaveURL(/\/room\/[a-z]+-[a-z]+-[a-z2-9]{8}$/);
}

test('the two people of a space meet in their movie room', async ({ browser }) => {
	const { enzo, lin } = await couple(browser);
	await openPrivateRoom(enzo);
	await openPrivateRoom(lin);
	await expect(lin).toHaveURL(enzo.url());
	await expect(lin.getByText('Here: Enzo')).toBeVisible();
	await expect(enzo.getByText('Here: Lin')).toBeVisible();
});

test('someone else cannot open the room, even with its link', async ({ browser }) => {
	const { enzo } = await couple(browser);
	await openPrivateRoom(enzo);
	const roomUrl = enzo.url();
	const stranger = await signUp(browser, 'Sam', `sam-${Date.now()}@example.com`);
	await stranger.goto(roomUrl);
	await expect(
		stranger.getByText('This movie room belongs to another space.', { exact: false })
	).toBeVisible();
	const ticket = await stranger.request.get(`${new URL(roomUrl).pathname}/ticket`);
	expect(ticket.status()).toBe(403);
});

test('signed-out visitors are sent to sign in from a private room', async ({ browser, page }) => {
	const { enzo } = await couple(browser);
	await openPrivateRoom(enzo);
	const path = new URL(enzo.url()).pathname;
	await page.goto(path);
	await expect(page).toHaveURL(`/signin?next=${encodeURIComponent(path)}`);
});

test('the video call works both ways and ends for both (fake camera)', async ({
	browser,
	browserName
}) => {
	test.skip(browserName !== 'chromium', 'Fake camera flags are Chromium-only');
	test.setTimeout(120_000);
	const { enzo, lin } = await couple(browser);
	await openPrivateRoom(enzo);
	await openPrivateRoom(lin);
	await expect(enzo.getByText('Here: Lin')).toBeVisible();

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
