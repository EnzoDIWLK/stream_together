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

test('each person sets the film and the voices to their own level', async ({
	browser,
	browserName
}) => {
	test.skip(browserName !== 'chromium', 'Fake camera flags are Chromium-only');
	test.setTimeout(120_000);
	const { enzo, vicky } = await couple(browser);
	await openPrivateRoom(enzo);
	await openPrivateRoom(vicky);
	// A film sent through the server gives Vicky the player and its controls.
	await enzo.getByLabel('Film file').setInputFiles({
		name: 'sound-test.mp4',
		mimeType: 'video/mp4',
		buffer: Buffer.alloc(2048, 7)
	});
	await enzo.getByRole('button', { name: 'Send to Vicky' }).click();
	await vicky.getByRole('button', { name: 'Watch sound-test' }).click();
	await enzo.getByRole('button', { name: 'Start video call' }).click();
	await expect(vicky.locator('[data-remote-video]')).toHaveCount(1, { timeout: 20_000 });

	const film = vicky.locator('video[preload="auto"]');
	const voice = vicky.locator('[data-remote-video]');
	const level = (el: typeof film) => el.evaluate((v: HTMLVideoElement) => [v.volume, v.muted]);

	await vicky.getByText('Sound', { exact: true }).click();
	await vicky.getByRole('slider', { name: 'Film sound' }).fill('30');
	await vicky.getByRole('slider', { name: "Enzo's voice" }).fill('80');
	await expect.poll(() => level(film)).toEqual([0.3, false]);
	await expect.poll(() => level(voice)).toEqual([0.8, false]);

	await vicky.getByRole('button', { name: 'Mute: Film sound' }).click();
	await expect.poll(() => level(film)).toEqual([0.3, true]);
	await expect(vicky.getByRole('button', { name: 'Unmute: Film sound' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	// Remembered for next time.
	await vicky.reload();
	await vicky.getByRole('button', { name: 'Watch sound-test' }).click();
	await vicky.getByText('Sound', { exact: true }).click();
	await expect(vicky.getByRole('button', { name: 'Unmute: Film sound' })).toBeVisible();
	await expect(vicky.getByRole('slider', { name: "Enzo's voice" })).toHaveValue('80');
});
