import { expect, test, type Page } from '@playwright/test';

const ROOT = '/tmp/istorya-backup-e2e';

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

test('automatic backups can be scheduled with encryption enabled', async ({ page }) => {
  await onboard(page);
  await page.getByLabel('Interval (minutes, 0 disables)').fill('60');
  await page
    .getByLabel('Encrypt automatic backups with the local backup key')
    .check();
  await page.getByRole('button', { name: 'Save backup schedule' }).click();
  await expect(page.getByText('Backup schedule saved.')).toBeVisible();
  await expect(
    page.getByLabel('Encrypt automatic backups with the local backup key'),
  ).toBeChecked();
  await page.getByRole('button', { name: 'Show backup key' }).click();
  await expect(
    page.getByText(/Automatic backup encryption keys are stored by the desktop application/),
  ).toBeVisible();
});
