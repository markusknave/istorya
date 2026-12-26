import { expect, test, type Page } from '@playwright/test';

const ROOT = '/tmp/istorya-app-lock-e2e';

async function onboard(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Keep the whole story/i })).toBeVisible();
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Projects folder').fill(ROOT);
  await page.getByRole('radio', { name: /Keep AI off/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Project title').fill('The Salt Road');
  await page.getByLabel('Author name (optional)').fill('A. Writer');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
}

test('app lock requires the configured password to unlock', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByLabel('New app lock password').fill('correct horse');
  await page.getByLabel('Confirm app lock password').fill('correct horse');
  await page.getByRole('button', { name: 'Enable app lock' }).click();
  await expect(page.getByText('App lock enabled.')).toBeVisible();

  await page.getByRole('button', { name: 'Lock now' }).click();
  await expect(page.getByRole('dialog', { name: 'App locked' })).toBeVisible();
  await page.getByLabel('App lock password').fill('wrong password');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText('Incorrect password.')).toBeVisible();
  await page.getByLabel('App lock password').fill('correct horse');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('dialog', { name: 'App locked' })).toBeVisible();
  await page.getByLabel('App lock password').fill('correct horse');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();

  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByLabel('Current app lock password').fill('correct horse');
  await page.getByRole('button', { name: 'Disable app lock' }).click();
  await expect(page.getByText('App lock disabled.')).toBeVisible();
});
