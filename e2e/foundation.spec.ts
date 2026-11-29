import { expect, test, type Page } from '@playwright/test';

const ROOT = '/tmp/istorya-e2e';

async function onboard(page: Page, title = 'The Salt Road') {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Keep the whole story/i })).toBeVisible();
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Projects folder').fill(ROOT);
  await page.getByRole('radio', { name: /Keep AI off/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByLabel('Project title').fill(title);
  await page.getByLabel('Author name (optional)').fill('A. Writer');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
}

test('onboarding creates a project and saves writing across reloads', async ({ page }) => {
  await onboard(page);

  const editor = page.getByLabel('Manuscript text');
  await expect(editor).toBeVisible();
  await editor.fill('The road was white with salt.');
  await page.keyboard.press('Control+s');

  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await expect(page.locator('.appbar-project strong')).toHaveText('The Salt Road');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'The road was white with salt.',
  );
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
});

test('recovery banner restores an unsaved draft after a reload', async ({ page }) => {
  await onboard(page);

  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByLabel('Autosave after inactivity (seconds)').fill('30');
  await page.getByRole('button', { name: 'Back' }).click();

  const editor = page.getByLabel('Manuscript text');
  await editor.fill('Draft written just before the crash.');
  await page.waitForTimeout(2200);

  await page.reload();
  await expect(page.getByText('Unsaved draft recovered')).toBeVisible();
  await page.getByRole('button', { name: 'Restore draft' }).click();
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'Draft written just before the crash.',
  );
  await expect(page.getByText('Unsaved draft recovered')).toHaveCount(0);
});

test('chapters and scenes can be added from the binder', async ({ page }) => {
  await onboard(page);

  await page.getByRole('button', { name: 'Add chapter to Book One' }).click();
  await page.getByLabel('Chapter title').fill('Chapter Two');
  await page.getByRole('button', { name: 'Add chapter', exact: true }).click();

  const chapterTwo = page.getByRole('button', { name: /^Chapter Two/ });
  await expect(chapterTwo).toBeVisible();
  await chapterTwo.click();
  await page.getByLabel('Manuscript text').fill('Second chapter text.');

  await page.getByRole('button', { name: 'Add scene to Chapter Two' }).click();
  await page.getByLabel('Scene title').fill('The ford');
  await page.getByRole('button', { name: 'Add scene', exact: true }).click();

  await expect(page.getByRole('button', { name: /^The ford/ })).toBeVisible();
});

test('an existing project folder can be reopened from the library', async ({ page }) => {
  await onboard(page);

  await page.getByRole('button', { name: 'Library' }).click();
  await page.getByLabel('Open an existing project folder').fill(`${ROOT}/the-salt-road`);
  await page.getByRole('button', { name: 'Open project' }).click();

  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await expect(page.locator('.appbar-project strong')).toHaveText('The Salt Road');
});

test('searches the manuscript and opens a result', async ({ page }) => {
  await onboard(page);

  const editor = page.getByLabel('Manuscript text');
  await editor.fill('The salt road ran north.');
  await page.keyboard.press('Control+s');

  await page.getByRole('button', { name: 'Add chapter to Book One' }).click();
  await page.getByLabel('Chapter title').fill('Maps and borders');
  await page.getByRole('button', { name: 'Add chapter', exact: true }).click();
  await page.getByLabel('Manuscript text').fill('A second chapter about maps.');
  await page.keyboard.press('Control+s');

  await page.getByRole('button', { name: 'Search manuscript' }).click();
  await page.getByLabel('Search manuscript text').fill('maps');

  const hit = page.locator('.search-hit', { hasText: 'Maps and borders' });
  await expect(hit).toBeVisible();
  await hit.click();

  await expect(page.getByRole('heading', { name: 'Maps and borders' })).toBeVisible();
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'A second chapter about maps.',
  );
});

test('AI consent defaults to off and can be enabled in settings', async ({ page }) => {
  await onboard(page);

  await page.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.getByTestId('ai-state')).toContainText('AI is off');

  await page.getByRole('radio', { name: /^On/ }).check();
  await expect(page.getByTestId('ai-state')).toContainText('AI consent is on');

  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByLabel('Manuscript text')).toBeVisible();
});
