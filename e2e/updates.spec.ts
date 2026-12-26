import { expect, test, type Page } from './test-fixtures';

const ROOT = '/tmp/istorya-updates-e2e';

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

test('update checks use the selected channel and require confirmation', async ({ page }) => {
  await onboard(page);
  const requested: string[] = [];
  await page.route('https://github.com/markusknave/istorya/releases/download/**/latest.json', async (route) => {
    requested.push(route.request().url());
    await route.fulfill({
      status: 200,
      headers: {
        'content-type': 'application/json',
        'access-control-allow-origin': '*',
      },
      body: JSON.stringify({
        version: '0.2.0',
        notes: 'Map layer fixes and a safer updater.',
        pub_date: '2026-12-27T00:00:00Z',
        platforms: {
          'linux-x86_64': {
            url: 'https://github.com/markusknave/istorya/releases/download/v0.2.0/istorya.AppImage',
            signature: 'test-signature',
          },
        },
      }),
    });
  });

  await page.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.getByLabel('Update channel')).toHaveValue('stable');
  await page.getByLabel('Update channel').selectOption('beta');
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await expect(page.getByRole('dialog', { name: 'Confirm update installation' })).toBeVisible();
  await expect(page.getByText('Map layer fixes and a safer updater.')).toBeVisible();
  expect(requested[0]).toContain('/releases/download/updater-beta/latest.json');

  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByRole('dialog', { name: 'Confirm update installation' })).toHaveCount(0);
  await expect(page.getByText('Update postponed. The current version is unchanged.')).toBeVisible();

  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByRole('button', { name: 'Download and install' }).click();
  await expect(page.getByText('The update was not installed. The current version is unchanged.')).toBeVisible();
  await expect(page.getByText('Updates install only in the desktop application.')).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.getByLabel('Update channel')).toHaveValue('beta');
});
