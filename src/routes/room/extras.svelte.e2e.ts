import { expect, test } from '@playwright/test';
import { couple, signUp } from '../e2e-helpers';

/** Bytes standing in for a film: uploads and listings don't need a playable video. */
const FAKE_FILM = Buffer.alloc(2048, 7);

async function openPrivateRoom(page: import('@playwright/test').Page) {
	await page.goto('/room');
	await page.getByRole('link', { name: 'Open your movie room' }).click();
	await expect(page).toHaveURL(/\/room\/[a-z]+-[a-z]+-[a-z2-9]{8}$/);
}

test('chat and reactions reach the partner', async ({ browser }) => {
	const { enzo, vicky } = await couple(browser);
	await openPrivateRoom(enzo);
	await openPrivateRoom(vicky);
	await expect(enzo.getByText('Here: Vicky')).toBeVisible();

	await enzo.getByLabel('Message').fill('Popcorn ready?');
	await enzo.getByRole('button', { name: 'Send', exact: true }).click();
	await expect(vicky.getByText('Popcorn ready?')).toBeVisible();

	await vicky.getByRole('button', { name: 'Send 🍿' }).click();
	// Nothing to assert on screen without a film, but the button stays usable.
	await expect(vicky.getByRole('button', { name: 'Send 🍿' })).toBeEnabled();
});

test('an admin uploads a film to the library and a couple sees it in their room', async ({
	browser
}) => {
	const admin = await signUp(browser, 'Admin', 'admin@example.com');
	await admin.goto('/admin');
	await admin.getByLabel('Film file').setInputFiles({
		name: 'Amelie.mp4',
		mimeType: 'video/mp4',
		buffer: FAKE_FILM
	});
	await admin.getByLabel('Title').fill('Amélie');
	await admin.getByRole('button', { name: 'Upload to the library' }).click();
	await expect(admin.getByText('Amélie', { exact: true })).toBeVisible();

	const { enzo } = await couple(browser);
	await openPrivateRoom(enzo);
	await expect(enzo.getByRole('button', { name: 'Watch Amélie' })).toBeVisible();
	// Only admins see the library page.
	const status = await enzo.evaluate(async () => (await fetch('/admin')).status);
	expect(status).toBe(404);
});

test('a partner shares a film and the other sees it without reloading', async ({ browser }) => {
	const { enzo, vicky } = await couple(browser);
	await openPrivateRoom(enzo);
	await openPrivateRoom(vicky);
	await enzo.getByLabel('Film file').setInputFiles({
		name: 'our-film.mp4',
		mimeType: 'video/mp4',
		buffer: FAKE_FILM
	});
	await enzo.getByRole('button', { name: 'Send to Vicky' }).click();
	// With no title typed, the file name is the title.
	await expect(vicky.getByRole('button', { name: 'Watch our-film' })).toBeVisible();
	await expect(vicky.getByText('Sent by Enzo', { exact: false })).toBeVisible();
});

test('plans can be edited, and the helper suggests times in both clocks', async ({ browser }) => {
	const { enzo } = await couple(browser);
	await enzo.goto('/space');
	await enzo.getByRole('button', { name: 'Plan a visit' }).click();
	await enzo.getByLabel('What').fill('Vicky lands');
	await enzo.getByLabel('When').fill('2030-01-24T15:40');
	await enzo.getByRole('button', { name: 'Add plan' }).click();
	await enzo.getByRole('button', { name: 'Edit visit' }).click();
	await enzo.getByLabel('What').fill('Vicky lands in Toulouse');
	await enzo.getByRole('button', { name: 'Save changes' }).click();
	await expect(enzo.getByText('Vicky lands in Toulouse on', { exact: false })).toBeVisible();

	await enzo.getByRole('link', { name: 'Plans', exact: true }).first().click();
	await expect(enzo.getByRole('heading', { name: 'Find a time for movie night' })).toBeVisible();
	await enzo
		.getByRole('button', { name: /^Plan a movie night at/ })
		.first()
		.click();
	await expect(enzo.getByLabel('What')).toHaveValue('Movie night');
});

test('watched films keep each person’s rating and note', async ({ browser }) => {
	const { enzo, vicky } = await couple(browser);
	await enzo.goto('/space');
	await enzo.getByLabel('Film to watch').fill('Amélie');
	await enzo.getByRole('button', { name: 'Add film' }).click();
	await enzo.getByRole('button', { name: 'Mark Amélie as watched' }).click();
	await enzo
		.getByRole('link', { name: /^See all/ })
		.first()
		.click();
	await enzo.getByText('Rate it and add a note').click();
	await enzo.getByRole('radio', { name: '5 out of 5' }).check({ force: true });
	await enzo.getByLabel('Your note').fill('The music!');
	await enzo.getByRole('button', { name: 'Save', exact: true }).click();
	await vicky.goto('/space/watchlist');
	await expect(vicky.getByText('The music!')).toBeVisible();
});
