import { expect, test } from '@playwright/test';

test('sign up, invite your partner, and share a space', async ({ browser }) => {
	const stamp = Date.now();
	const enzo = await (await browser.newContext()).newPage();
	const lin = await (await browser.newContext()).newPage();

	await enzo.goto('/signup');
	await enzo.getByLabel('Your first name').fill('Enzo');
	await enzo.getByLabel('Email').fill(`enzo-${stamp}@example.com`);
	await enzo.getByLabel('Password').fill('correct horse battery');
	await enzo.getByLabel('Your time zone').selectOption('Europe/Paris');
	await enzo.getByRole('button', { name: 'Create my account' }).click();
	await expect(enzo.getByText('Waiting for your partner')).toBeVisible();

	await enzo.getByRole('link', { name: 'Invite your partner' }).click();
	await enzo.getByRole('button', { name: 'Create invite link' }).click();
	const link = await enzo.getByLabel('Invite your partner').inputValue();
	expect(link).toMatch(/\/join\/[\w-]+$/);

	await lin.goto(link);
	await expect(lin.getByRole('heading', { name: "Join Enzo's space" })).toBeVisible();
	await lin.getByRole('link', { name: 'Create my account' }).click();
	await lin.getByLabel('Your first name').fill('Lin');
	await lin.getByLabel('Email').fill(`lin-${stamp}@example.cn`);
	await lin.getByLabel('Password').fill('another long secret');
	await lin.getByLabel('Your time zone').selectOption('Asia/Shanghai');
	await lin.getByRole('button', { name: 'Create my account' }).click();
	await expect(lin.getByText('You and Enzo share this space.')).toBeVisible();

	await enzo.reload();
	await expect(enzo.getByText('You and Lin share this space.')).toBeVisible();
});

test('a wrong password is refused with a clear message', async ({ page }) => {
	await page.goto('/signin');
	await page.getByLabel('Email').fill('nobody@example.com');
	await page.getByLabel('Password').fill('wrong password');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toHaveText(
		"That email and password don't match. Check both and try again."
	);
});

test('someone who already has an account can paste the invite link in their space', async ({
	browser
}) => {
	const stamp = Date.now();
	const signUp = async (name: string, email: string) => {
		const page = await (await browser.newContext()).newPage();
		await page.goto('/signup');
		await page.getByLabel('Your first name').fill(name);
		await page.getByLabel('Email').fill(email);
		await page.getByLabel('Password').fill('long enough secret');
		await page.getByRole('button', { name: 'Create my account' }).click();
		await expect(page.getByText('Waiting for your partner')).toBeVisible();
		return page;
	};
	const enzo = await signUp('Enzo', `enzo-paste-${stamp}@example.com`);
	const lin = await signUp('Lin', `lin-paste-${stamp}@example.cn`);

	await enzo.goto('/space/invite');
	await enzo.getByRole('button', { name: 'Create invite link' }).click();
	const link = await enzo.getByLabel('Invite your partner').inputValue();

	const box = lin.getByLabel('Got a link from your partner? Paste it here');
	await box.fill('not a link');
	await lin.getByRole('button', { name: 'Join their space' }).click();
	await expect(lin.getByText("That isn't an invite link.", { exact: false })).toBeVisible();

	await box.fill(link);
	await lin.getByRole('button', { name: 'Join their space' }).click();
	await expect(lin.getByText('You and Enzo share this space.')).toBeVisible();
});
