import { expect, test } from '@playwright/test';
import { couple, signUp } from './e2e-helpers';

test('sign up, invite your partner, and share a space', async ({ browser }) => {
	const stamp = Date.now();
	const enzo = await (await browser.newContext()).newPage();
	const vicky = await (await browser.newContext()).newPage();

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

	await vicky.goto(link);
	await expect(vicky.getByRole('heading', { name: "Join Enzo's space" })).toBeVisible();
	await vicky.getByRole('link', { name: 'Create my account' }).click();
	await vicky.getByLabel('Your first name').fill('Vicky');
	await vicky.getByLabel('Email').fill(`vicky-${stamp}@example.cn`);
	await vicky.getByLabel('Password').fill('another long secret');
	await vicky.getByLabel('Your time zone').selectOption('Asia/Shanghai');
	await vicky.getByRole('button', { name: 'Create my account' }).click();
	await expect(vicky.getByText('You and Enzo share this space.')).toBeVisible();

	await enzo.reload();
	await expect(enzo.getByText('You and Vicky share this space.')).toBeVisible();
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
	// couple() signs both up and joins through the paste box; here we also check a bad paste.
	const stamp = Date.now();
	const sam = await signUp(browser, 'Sam', `sam-paste-${stamp}@example.com`);
	await sam.getByLabel('Got a link from your partner? Paste it here').fill('not a link');
	await sam.getByRole('button', { name: 'Join their space' }).click();
	await expect(sam.getByText("That isn't an invite link.", { exact: false })).toBeVisible();

	const { enzo, vicky } = await couple(browser);
	await enzo.goto('/space');
	await expect(enzo.getByText('You and Vicky share this space.')).toBeVisible();
	await expect(vicky.getByText('You and Enzo share this space.')).toBeVisible();
});
