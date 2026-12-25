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
	// The fake microphone "talks": keep the film from dipping while it does, to read exact levels.
	await vicky.getByLabel('Lower the film when someone talks').uncheck();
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

test('in full screen the controls fade out, and the chat stays beside the film', async ({
	browser,
	browserName
}) => {
	test.skip(browserName !== 'chromium', 'Full screen is tested in Chromium');
	test.setTimeout(120_000);
	const { enzo, vicky } = await couple(browser);
	await openPrivateRoom(enzo);
	await openPrivateRoom(vicky);
	// A real (tiny) film on the server, so both sides can play it.
	await enzo.getByLabel('Film file').setInputFiles('src/routes/room/fixtures/test-film.mp4');
	await enzo.getByRole('button', { name: 'Send to Vicky' }).click();
	await enzo.getByRole('button', { name: 'Watch test-film' }).click();
	await vicky.getByRole('button', { name: 'Watch test-film' }).click();

	await vicky.getByRole('button', { name: 'Full screen' }).click();
	await expect.poll(() => vicky.evaluate(() => document.fullscreenElement !== null)).toBe(true);
	const sidebar = vicky.getByRole('complementary', { name: 'Chat' });
	await expect(sidebar).toBeVisible();
	// The card under the player is replaced by the sidebar while in full screen.
	await expect(vicky.locator('#chat-input')).toHaveCount(1);

	// Messages both ways, and reactions, without leaving full screen.
	await enzo.getByLabel('Message').fill('Ready for the twist?');
	await enzo.getByRole('button', { name: 'Send', exact: true }).click();
	await expect(sidebar.getByText('Ready for the twist?')).toBeVisible();
	await sidebar.getByLabel('Message').fill('Always');
	await sidebar.getByRole('button', { name: 'Send', exact: true }).click();
	await expect(enzo.getByText('Always', { exact: true })).toBeVisible();
	await sidebar.getByRole('button', { name: 'Send 🍿' }).click();

	// Playing and left alone for a few seconds, the controls fade out; a mouse move brings them back.
	const controls = vicky.getByRole('group', { name: 'Player controls' });
	await vicky.mouse.move(10, 10);
	await controls.getByRole('button', { name: 'Play' }).click();
	await expect(controls.getByRole('button', { name: 'Pause' })).toBeVisible({ timeout: 15_000 });
	await vicky.mouse.move(200, 200);
	await expect(controls).toHaveCSS('opacity', '0', { timeout: 10_000 });
	await expect(sidebar).toBeVisible();
	await vicky.mouse.move(300, 300);
	await expect(controls).toHaveCSS('opacity', '1');

	// The chat can be hidden, and Enter brings it back with the cursor in the message box.
	await controls.getByRole('button', { name: 'Hide chat' }).click();
	await expect(sidebar).toHaveCount(0);
	await vicky.mouse.click(200, 200);
	await vicky.keyboard.press('Enter');
	await expect(sidebar.getByLabel('Message')).toBeFocused();
});

test('the call survives a reload and a dropped site connection', async ({
	browser,
	browserName
}) => {
	test.skip(browserName !== 'chromium', 'Fake camera flags are Chromium-only');
	test.setTimeout(150_000);
	const { enzo, vicky } = await couple(browser);
	// Lets the test cut Vicky's connection to the site, as a network blip would.
	await vicky.addInitScript(() => {
		const sockets: WebSocket[] = [];
		const Native = window.WebSocket;
		window.WebSocket = class extends Native {
			constructor(...args: ConstructorParameters<typeof WebSocket>) {
				super(...args);
				sockets.push(this);
			}
		};
		(window as unknown as { dropSite: () => void }).dropSite = () =>
			sockets.forEach((s) => s.close());
	});
	await openPrivateRoom(enzo);
	await openPrivateRoom(vicky);
	await expect(enzo.getByText('Here: Vicky')).toBeVisible();
	await enzo.getByRole('button', { name: 'Start video call' }).click();
	await expect(enzo.getByRole('button', { name: 'End call' })).toBeVisible();
	await vicky.getByRole('button', { name: 'Start video call' }).click();
	const seesPicture = (page: typeof enzo) =>
		expect
			.poll(
				() =>
					page
						.locator('[data-remote-video]')
						.first()
						.evaluate((v: HTMLVideoElement) => v.videoWidth)
						.catch(() => 0),
				{ timeout: 30_000 }
			)
			.toBeGreaterThan(0);
	await seesPicture(enzo);
	await seesPicture(vicky);

	// Vicky reloads: Enzo's call isn't ended, and hers comes back by itself.
	await vicky.reload();
	await expect(vicky.getByRole('button', { name: 'End call' })).toBeVisible({ timeout: 20_000 });
	await expect(enzo.getByText('ended the call', { exact: false })).toHaveCount(0);
	await expect(enzo.getByRole('button', { name: 'End call' })).toBeVisible();
	await seesPicture(vicky);
	await seesPicture(enzo);

	// Vicky's connection to the site drops: the call itself keeps going on both sides.
	await vicky.evaluate(() => (window as unknown as { dropSite: () => void }).dropSite());
	await expect(vicky.getByText('Connection lost', { exact: false })).toBeVisible();
	await expect(vicky.locator('[data-remote-video]')).toHaveCount(1);
	await expect(enzo.locator('[data-remote-video]')).toHaveCount(1);
	await expect(vicky.getByText('Here: Enzo')).toBeVisible({ timeout: 20_000 });
	await expect(vicky.locator('[data-remote-video]')).toHaveCount(1);
	await seesPicture(vicky);
	await seesPicture(enzo);
	await expect(enzo.getByRole('button', { name: 'End call' })).toBeVisible();
});

test('the film gets quieter while the other person talks, unless switched off', async ({
	browser,
	browserName
}) => {
	test.skip(browserName !== 'chromium', 'Fake camera flags are Chromium-only');
	test.setTimeout(120_000);
	const { enzo, vicky } = await couple(browser);
	await openPrivateRoom(enzo);
	await openPrivateRoom(vicky);
	await enzo.getByLabel('Film file').setInputFiles('src/routes/room/fixtures/test-film.mp4');
	await enzo.getByRole('button', { name: 'Send to Vicky' }).click();
	await vicky.getByRole('button', { name: 'Watch test-film' }).click();
	// Enzo's fake microphone "talks" for 1.5 s, then is quiet for 1.5 s (fixtures/voice.wav).
	await enzo.getByRole('button', { name: 'Start video call' }).click();
	await expect(vicky.locator('[data-remote-video]')).toHaveCount(1, { timeout: 20_000 });

	const film = vicky.locator('video[preload="auto"]');
	/** The film's volume, sampled for a few seconds. */
	const volumes = async () => {
		const seen: number[] = [];
		for (let i = 0; i < 40; i++) {
			seen.push(await film.evaluate((v: HTMLVideoElement) => v.volume));
			await vicky.waitForTimeout(100);
		}
		return seen;
	};
	await expect
		.poll(async () => Math.min(...(await volumes())), { timeout: 30_000 })
		.toBeLessThan(0.5);
	// And it comes back up between sentences.
	expect(Math.max(...(await volumes()))).toBeGreaterThan(0.9);

	await vicky.getByText('Sound', { exact: true }).click();
	await vicky.getByLabel('Lower the film when someone talks').uncheck();
	await vicky.waitForTimeout(1_500);
	expect(Math.min(...(await volumes()))).toBe(1);
});

test('"Just us" pauses and unloads the film for both, and gives the call the whole screen', async ({
	browser,
	browserName
}) => {
	test.skip(browserName !== 'chromium', 'Fake camera flags are Chromium-only');
	test.setTimeout(120_000);
	const { enzo, vicky } = await couple(browser);
	await openPrivateRoom(enzo);
	await openPrivateRoom(vicky);
	await enzo.getByLabel('Film file').setInputFiles('src/routes/room/fixtures/test-film.mp4');
	await enzo.getByRole('button', { name: 'Send to Vicky' }).click();
	await enzo.getByRole('button', { name: 'Watch test-film' }).click();
	await vicky.getByRole('button', { name: 'Watch test-film' }).click();
	await enzo.getByRole('button', { name: 'Start video call' }).click();
	await expect(vicky.locator('[data-remote-video]')).toHaveCount(1, { timeout: 20_000 });

	await vicky.getByRole('button', { name: 'Just us' }).click();
	for (const page of [enzo, vicky]) {
		await expect(page.getByRole('button', { name: 'Back to the film' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Just us' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		// The film isn't loading any more, and can't be played until "Back to the film".
		await expect
			.poll(() => page.locator('video[preload="auto"]').evaluate((v) => v.getAttribute('src')))
			.toBeNull();
		await expect(page.getByRole('button', { name: 'Play' })).toBeDisabled();
	}
	const filmRequests: string[] = [];
	const record = (request: { url: () => string }) => {
		if (/\/films\/[A-Za-z0-9_-]+$/.test(request.url())) filmRequests.push(request.url());
	};
	enzo.on('request', record);
	vicky.on('request', record);
	await enzo.waitForTimeout(2_000);
	expect(filmRequests).toEqual([]);

	await enzo.getByRole('button', { name: 'Back to the film' }).click();
	for (const page of [enzo, vicky]) {
		await expect(page.getByRole('button', { name: 'Back to the film' })).toHaveCount(0);
		await expect
			.poll(() => page.locator('video[preload="auto"]').evaluate((v) => v.getAttribute('src')))
			.toMatch(/^\/films\//);
		await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 15_000 });
	}
});
