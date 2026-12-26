import { expect, test, type Page } from '@playwright/test';

const ROOT = '/tmp/istorya-attribution-e2e';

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

test('asset attributions can be saved and deleted', async ({ page }) => {
  await onboard(page);
  await page.getByText('Asset attribution', { exact: true }).click();
  await page.getByLabel('Asset path').fill('assets\\maps\\harbor.png');
  await page.getByLabel('Attribution title').fill('Harbor map');
  await page.getByLabel('Attribution author').fill('A. Artist');
  await page.getByLabel('Source URL').fill('https://example.test/harbor');
  await page.getByLabel('License').fill('CC BY 4.0');
  await page.getByLabel('Attribution notes').fill('Used with permission.');
  await page.getByRole('button', { name: 'Save attribution' }).click();
  await expect(
    page.getByRole('list', { name: 'Asset attributions' }),
  ).toContainText('Harbor map · assets/maps/harbor.png · CC BY 4.0 · A. Artist');

  await page.getByRole('button', { name: 'Delete attribution Harbor map' }).click();
  await expect(page.getByText('No asset attributions yet.')).toBeVisible();
});
