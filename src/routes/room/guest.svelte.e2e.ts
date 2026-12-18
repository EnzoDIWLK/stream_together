import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';

/** A visitor with no account, in their own browser profile. */
async function visitor(browser: Browser): Promise<Page> {
	const context = await browser.newContext();
	return context.newPage();
}

async function enter(page: Page, url: string, name: string) {
	await page.goto(url);
	await page.getByLabel('Your name').fill(name);
	await page.getByRole('button', { name: 'Enter the room' }).click();
}

test('guests meet in a room with just a name, four at most', async ({ browser }) => {
	test.setTimeout(90_000);
	const ana = await visitor(browser);
	await ana.goto('/room');
	await ana.getByRole('button', { name: 'Start a guest room' }).click();
	await expect(ana).toHaveURL(/\/room\/g-[a-z]+-[a-z]+-[a-z2-9]{8}$/);
	const roomUrl = ana.url();
	await ana.getByLabel('Your name').fill('Ana');
	await ana.getByRole('button', { name: 'Enter the room' }).click();
	await expect(ana.getByText('Waiting for others to join', { exact: false })).toBeVisible();

	// Joining by pasting the link on the movie room page.
	const ben = await visitor(browser);
	await ben.goto('/room');
	await ben.getByLabel('Got a room link? Paste it here').fill(roomUrl);
	await ben.getByRole('button', { name: 'Join room' }).click();
	await expect(ben).toHaveURL(roomUrl);
	await ben.getByLabel('Your name').fill('Ben');
	await ben.getByRole('button', { name: 'Enter the room' }).click();

	const cleo = await visitor(browser);
	await enter(cleo, roomUrl, 'Cleo');
	const dan = await visitor(browser);
	await enter(dan, roomUrl, 'Dan');

	await expect(ana.getByText('Here: Ben, Cleo, Dan')).toBeVisible();
	await expect(dan.getByText('Here: Ana, Ben, Cleo')).toBeVisible();

	const eve = await visitor(browser);
	await enter(eve, roomUrl, 'Eve');
	await expect(eve.getByText('This guest room already has 4 people.')).toBeVisible();
});

test('a pasted link that is not a room link is refused', async ({ page }) => {
	await page.goto('/room');
	await page.getByLabel('Got a room link? Paste it here').fill('hello world');
	await page.getByRole('button', { name: 'Join room' }).click();
	await expect(
		page.getByText("That doesn't look like a room link", { exact: false })
	).toBeVisible();
});
