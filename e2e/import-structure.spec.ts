import { expect, test, type Page } from '@playwright/test';
import {
  applyAiStructureProposal,
  buildImportRefinePrompt,
  type ImportStructureProposal,
} from '../src/ui/importStructure';

const ROOT = '/tmp/istorya-import-structure-e2e';
const SOURCE = `---
author: Harbor Writer
---
# Harbor
Opening.

### Scene A
Dock.

# Archive
## Notes
Keep this separate.
`;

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

async function chooseFile(page: Page) {
  await page.getByLabel('Import manuscript files').setInputFiles({
    name: 'harbor.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from(SOURCE),
  });
  await expect(page.getByRole('dialog', { name: 'Import structure proposal' })).toBeVisible();
}

test('AI structure refinement keeps notes and rejects dropped text', () => {
  const current: ImportStructureProposal = {
    chapters: [
      { title: 'One', content: 'The harbor opened at dawn.', scenes: [] },
      { title: 'Two', content: 'The salt road was empty.', scenes: [] },
    ],
    notes: ['Author note'],
    metadata: [{ key: 'author', value: 'Harbor Writer' }],
  };
  expect(buildImportRefinePrompt(current)).toContain('The harbor opened at dawn.');
  const refined = applyAiStructureProposal(
    current,
    '```json\n{"chapters":[{"title":"Harbor","content":"The harbor opened at dawn.","scenes":[{"title":"Salt Road","content":"The salt road was empty."}]}]}\n```',
  );
  expect(refined.chapters[0]?.title).toBe('Harbor');
  expect(refined.chapters[0]?.scenes[0]?.title).toBe('Salt Road');
  expect(refined.notes).toEqual(['Author note']);
  expect(refined.metadata).toEqual([{ key: 'author', value: 'Harbor Writer' }]);
  expect(() =>
    applyAiStructureProposal(
      current,
      '{"chapters":[{"title":"Harbor","content":"Short.","scenes":[]}]}',
    ),
  ).toThrow(/dropped too much imported text/);
  expect(() => applyAiStructureProposal(current, 'not json')).toThrow(
    /not a valid JSON structure proposal/,
  );
});

test('import structure proposals require approval and separate notes and metadata', async ({
  page,
}) => {
  await onboard(page);
  await chooseFile(page);
  await expect(page.getByText('Scene A', { exact: true })).toBeVisible();
  await expect(page.getByText(/Metadata: author=Harbor Writer/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancel import' }).click();
  await expect(page.getByRole('button', { name: /^Harbor/ })).toHaveCount(0);

  await chooseFile(page);
  await page.getByRole('button', { name: 'Approve import' }).click();
  await expect(page.getByRole('button', { name: /^Harbor/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Archive/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Import Notes/ })).toBeVisible();
  await page.getByRole('button', { name: /^Harbor/ }).click();
  await expect(page.getByRole('button', { name: 'Scene A' })).toBeVisible();
});
