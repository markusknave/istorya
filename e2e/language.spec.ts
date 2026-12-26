import { expect, test, type Page } from '@playwright/test';

const ROOT = '/tmp/istorya-language-e2e';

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

test('offline language check reports mechanical issues without AI', async ({ page }) => {
  await onboard(page);
  await page
    .getByLabel('Manuscript text')
    .fill('The the road  , then word,next and ( spaced ) and a pause!!');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');

  await page.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.getByRole('heading', { name: 'Offline language check' })).toBeVisible();
  await page.getByRole('button', { name: 'Run offline language check' }).click();

  const issues = page.getByRole('list', { name: 'Offline language issues' });
  await expect(issues).toContainText('Repeated word: "the"');
  await expect(issues).toContainText('Remove the space before ","');
  await expect(issues).toContainText('Add a space after ","');
  await expect(issues).toContainText('Repeated punctuation: "!!"');
  await expect(issues).toContainText('Repeated spaces.');
  await expect(issues).toContainText('Remove the space after "(".');
  await expect(issues).toContainText('Remove the space before ")".');
});
