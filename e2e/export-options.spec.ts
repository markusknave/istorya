import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';

const ROOT = '/tmp/istorya-export-options-e2e';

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

test('book export options add title page, contents, numbering, and running header/footer', async ({
  page,
}) => {
  await onboard(page);
  await page.getByLabel('Manuscript text').fill('A **bold** road.');
  await page.getByText('Book export options').click();
  await page.getByLabel('Layout template').selectOption('trade');
  await expect(page.getByLabel('PDF page size')).toHaveValue('6x9');
  await expect(page.getByLabel('Page footer')).toHaveValue('{page}');
  await page.getByLabel('Front matter template').selectOption('copyright');
  await expect(page.getByRole('textbox', { name: 'Front matter' })).toHaveValue(/Copyright/);
  await page.getByLabel('Title page').check();
  await page.getByLabel('Table of contents').check();
  await page.getByLabel('Number chapters').check();
  await page.getByLabel('Page header').fill('Salt Road Header');
  await page.getByLabel('Page footer').fill('Salt Road Footer {page}/{pages}');
  await page.getByRole('textbox', { name: 'Front matter' }).fill('For the test readers.');
  await page.getByLabel('PDF page size').selectOption('6x9');
  await page.getByLabel('Include print bleed').check();

  const epubPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export EPUB' }).click();
  const epubPath = await (await epubPromise).path();
  const epubEntries = unzipSync(new Uint8Array(readFileSync(epubPath!)));
  const titlePage = strFromU8(epubEntries['OEBPS/title.xhtml'] ?? new Uint8Array());
  expect(titlePage).toContain('The Salt Road');
  expect(titlePage).toContain('A. Writer');
  const chapter = strFromU8(epubEntries['OEBPS/chapter.xhtml'] ?? new Uint8Array());
  expect(chapter).toContain('Chapter 1: Chapter One');
  expect(chapter).toContain('For the test readers.');
  expect(chapter).toContain('Salt Road Header');
  expect(chapter).toContain('Salt Road Footer');

  const docxPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export DOCX' }).click();
  const docxPath = await (await docxPromise).path();
  const docxEntries = unzipSync(new Uint8Array(readFileSync(docxPath!)));
  const documentXml = strFromU8(docxEntries['word/document.xml'] ?? new Uint8Array());
  expect(documentXml).toContain('The Salt Road');
  expect(documentXml).toContain('Contents');
  expect(documentXml).toContain('For the test readers.');
  expect(documentXml).toContain('Chapter 1: Chapter One');
  expect(strFromU8(docxEntries['word/header1.xml'] ?? new Uint8Array())).toContain(
    'Salt Road Header',
  );
  expect(strFromU8(docxEntries['word/footer1.xml'] ?? new Uint8Array())).toContain(
    'Salt Road Footer',
  );

  const pdfPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PDF', exact: true }).click();
  const pdfPath = await (await pdfPromise).path();
  const pdf = readFileSync(pdfPath!).toString('latin1');
  expect(pdf.startsWith('%PDF')).toBe(true);
  expect(pdf).toContain('Contents');
  expect(pdf).toContain('For the test readers.');
  expect(pdf).toContain('Chapter 1: Chapter One');
  expect(pdf).toContain('Salt Road Header');
  expect(pdf).toMatch(/Salt Road Footer 2\/\d+/);
  expect(pdf).toContain('MediaBox [0 0 450 666]');
  expect(pdf).toContain('TrimBox [9 9 441 657]');
});
