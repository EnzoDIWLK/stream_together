import { expect, type Browser, type Page } from '@playwright/test';

/** Signs someone up in a fresh browser context and returns their page, on Your space. */
export async function signUp(
	browser: Browser,
	name: string,
	email: string,
	timeZone?: string
): Promise<Page> {
	const page = await (
		await browser.newContext({ permissions: ['camera', 'microphone'] })
	).newPage();
	await page.goto('/signup');
	await page.getByLabel('Your first name').fill(name);
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill('long enough secret');
	if (timeZone) await page.getByLabel('Your time zone').selectOption(timeZone);
	await page.getByRole('button', { name: 'Create my account' }).click();
	await expect(page.getByText('Waiting for your partner')).toBeVisible();
	return page;
}

/** Two accounts sharing one space: Enzo invited Lin, who pasted the link in her space. */
export async function couple(browser: Browser): Promise<{ enzo: Page; lin: Page }> {
	const stamp = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
	const enzo = await signUp(browser, 'Enzo', `enzo-${stamp}@example.com`);
	const lin = await signUp(browser, 'Lin', `lin-${stamp}@example.cn`);
	await enzo.goto('/space/invite');
	await enzo.getByRole('button', { name: 'Create invite link' }).click();
	const link = await enzo.getByLabel('Invite your partner').inputValue();
	await lin.getByLabel('Got a link from your partner? Paste it here').fill(link);
	await lin.getByRole('button', { name: 'Join their space' }).click();
	await expect(lin.getByText('You and Enzo share this space.')).toBeVisible();
	return { enzo, lin };
}
