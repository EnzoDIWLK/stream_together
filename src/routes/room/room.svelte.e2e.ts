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
	const { enzo, vicky } = await couple(browser);
	await openPrivateRoom(enzo);
	await openPrivateRoom(vicky);
	await expect(vicky).toHaveURL(enzo.url());
	await expect(vicky.getByText('Here: Enzo')).toBeVisible();
	await expect(enzo.getByText('Here: Vicky')).toBeVisible();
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
	const { enzo, vicky } = await couple(browser);
	await openPrivateRoom(enzo);
	await openPrivateRoom(vicky);
	await expect(enzo.getByText('Here: Vicky')).toBeVisible();

	await enzo.getByRole('button', { name: 'Start video call' }).click();
	await expect(enzo.getByRole('button', { name: 'End call' })).toBeVisible();

	// Vicky hasn't turned her camera on, but Enzo's picture reaches her.
	await expect(vicky.locator('figcaption', { hasText: 'Enzo' })).toBeVisible({ timeout: 20_000 });
	await expect
		.poll(
			() =>
				vicky
					.locator('figure video')
					.first()
					.evaluate((v: HTMLVideoElement) => v.videoWidth),
			{
				timeout: 20_000
			}
		)
		.toBeGreaterThan(0);

	// Receiving only, Vicky still sees the button to turn her own camera on.
	await vicky.getByRole('button', { name: 'Start video call' }).click();
	await expect(vicky.getByRole('button', { name: 'End call' })).toBeVisible();
	await expect(enzo.locator('figcaption', { hasText: 'Vicky' })).toBeVisible({ timeout: 20_000 });

	await enzo.getByRole('button', { name: 'End call' }).click();
	await expect(vicky.getByText('Enzo ended the call')).toBeVisible();
	await expect(vicky.getByRole('button', { name: 'Start video call' })).toBeVisible();
	await expect(vicky.locator('figure video')).toHaveCount(0);
});
