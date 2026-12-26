import { expect, test, type Page } from '@playwright/test';

const ROOT = '/tmp/istorya-tablet-e2e';

test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });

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

test('tablet layout keeps map tools touch-sized and places a marker by tap', async ({
  page,
}) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByLabel('New map').fill('Salt Road');
  await page.getByRole('button', { name: 'Create map' }).click();
  const map = page.getByRole('img', { name: 'Map Salt Road' });
  const box = await map.boundingBox();
  if (!box) {
    throw new Error('Map canvas has no box');
  }
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('.map-marker text', { hasText: 'Marker' })).toBeVisible();

  const undo = page.getByRole('button', { name: 'Undo' });
  const size = await undo.evaluate((element) => element.getBoundingClientRect().height);
  expect(size).toBeGreaterThanOrEqual(44);
});
