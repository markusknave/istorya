import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const ROOT = '/tmp/istorya-reader-e2e';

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

test('reader mode hides author-only entries and keeps profiles independent', async ({
  page,
}) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Character' }).click();
  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Mara');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await expect(page.getByRole('heading', { name: 'Mara' })).toBeVisible();
  await page.getByLabel('Summary').fill('A guide to the salt road.');
  await page.getByRole('button', { name: 'Save entity' }).first().click();
  await expect(page.getByText('Entity saved.')).toBeVisible();

  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('The Hidden Heir');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await page.getByLabel('Summary').fill('Must not be exposed.');
  await page.getByLabel('Visibility').selectOption('author_only');
  await page.getByRole('button', { name: 'Save entity' }).first().click();
  await expect(page.getByText('Entity saved.')).toBeVisible();

  await page.getByRole('button', { name: 'Graph', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Relationship graph' })).toBeVisible();
  await expect(
    page.locator('.graph-node').filter({ hasText: 'The Hidden Heir' }),
  ).toBeVisible();
  await page.locator('.graph-node').filter({ hasText: 'Mara' }).click();
  const entityPanel = page.getByRole('complementary', { name: 'Selected entity' });
  await entityPanel
    .getByLabel('Target')
    .selectOption({ label: 'The Hidden Heir · Character' });
  await entityPanel.getByLabel('Kind').fill('knows');
  await entityPanel.getByRole('button', { name: 'Add relationship' }).click();
  await expect(page.locator('.graph-toolbar .hint')).toContainText('1 relationships');
  await page.getByLabel('Viewer').selectOption({ label: 'Reader: Default reader' });
  await expect(page.locator('.graph-toolbar .hint')).toContainText('0 relationships');
  await expect(
    page.locator('.graph-node').filter({ hasText: 'The Hidden Heir' }),
  ).toHaveCount(0);
  await expect(page.locator('.graph-node').filter({ hasText: 'Mara' })).toBeVisible();

  await page.getByRole('button', { name: 'Write', exact: true }).click();
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('Mara waits at the ford. The Hidden Heir watches.');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');

  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(page.getByText('No chapters revealed for this profile.')).toBeVisible();
  await page.getByRole('button', { name: 'Reveal first chapter' }).click();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await expect(page.getByText('Mara waits at the ford.')).toBeVisible();
  await expect(
    page.getByRole('complementary', { name: 'Reader wiki' }).getByRole('button', {
      name: /Mara/,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('complementary', { name: 'Reader wiki' }).getByText('The Hidden Heir'),
  ).toHaveCount(0);
  await expect(
    page.getByRole('complementary', { name: 'Reader wiki' }).getByText('Must not be exposed.'),
  ).toHaveCount(0);
  await expect(page.getByText('The Hidden Heir watches.')).toBeVisible();

  await page.getByLabel('Search reading').fill('Mara');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Reader search results' }).getByText('Mara'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();

  const htmlPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export reader HTML' }).click();
  const htmlDownload = await htmlPromise;
  const html = await readFile((await htmlDownload.path())!, 'utf8');
  expect(html).toContain('<h3>Mara</h3>');
  expect(html).toContain('A guide to the salt road.');
  expect(html).not.toContain('<h3>The Hidden Heir</h3>');
  expect(html).not.toContain('Must not be exposed.');

  const epubPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export reader EPUB' }).click();
  const epub = await epubPromise;
  expect(epub.suggestedFilename()).toBe('reader-view.epub');

  const pdfPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export reader PDF' }).click();
  const pdf = await pdfPromise;
  const pdfBytes = await readFile((await pdf.path())!);
  expect(pdfBytes.subarray(0, 4).toString()).toBe('%PDF');
  expect(pdf.suggestedFilename()).toBe('reader-view.pdf');

  await page.getByRole('button', { name: 'Bookmark chapter' }).click();
  await expect(
    page.getByRole('region', { name: 'Reader bookmarks' }).getByText('Chapter One'),
  ).toBeVisible();
  await page.getByLabel('Note for Chapter One').fill('Check the ford scene.');
  await page.getByRole('button', { name: 'Add annotation' }).click();
  await expect(page.getByText('Check the ford scene.')).toBeVisible();

  await page.getByLabel('New reader name').fill('Beta reader');
  await page.getByRole('button', { name: 'Add reader' }).click();
  await expect(page.getByText('No chapters revealed for this profile.')).toBeVisible();
  await page.getByLabel('Reader profile').selectOption({ label: 'Default reader' });
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
});
