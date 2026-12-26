import { expect, test, type Page } from '@playwright/test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { buildTextPdf } from '../src/ui/textPdf';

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

  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByLabel('Markdown preview')).toContainText(
    'The road was white with salt.',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'The road was white with salt.',
  );
});

test('preview renders tables and keeps raw HTML read-only', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('| a | b |\n| - | - |\n\n<div>raw</div>');
  await page.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByLabel('Markdown preview');
  await expect(preview.locator('table')).toHaveCount(1);
  await expect(preview.locator('th')).toHaveText(['a', 'b']);
  const raw = preview.locator('pre.markdown-raw');
  await expect(raw).toHaveCount(1);
  await expect(raw).toContainText('<div>raw</div>');
});

test('rich text edits serialize inline emphasis back to Markdown', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('A road.');
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  const paragraph = rich.locator('[contenteditable="true"]').first();
  await expect(paragraph).toHaveText('A road.');
  await paragraph.focus();
  await paragraph.evaluate((element) => {
    element.innerHTML = 'A <strong>salty</strong> road.';
  });
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue('A **salty** road.');
  await page.reload();
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'A **salty** road.',
  );
});

test('rich text toolbar applies inline formatting', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('A road.');
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  const paragraph = rich.locator('[contenteditable="true"]').first();
  await paragraph.focus();
  await page.keyboard.press('Control+a');
  const toolbar = page.getByRole('toolbar', { name: 'Rich text formatting' });
  await toolbar.getByRole('button', { name: 'Bold' }).click();
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue('**A road.**');
});

test('rich text edits quotes, lists, and code', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('> A quote.\n\n- one\n- two\n\n```\ncode\n```');
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  const quote = rich.locator('blockquote');
  await expect(quote).toHaveText('A quote.');
  await quote.fill('A quote edited.');
  const first = rich.locator('li').first();
  await first.fill('first');
  const code = rich.locator('pre code');
  await code.fill('let x = 1;');
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue(/> A quote edited\./);
  await expect(editor).toHaveValue(/- first\n- two/);
  await expect(editor).toHaveValue(/```\nlet x = 1;\n```/);
});

test('rich text adds and removes list items', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('- one\n- two');
  await page.getByRole('button', { name: 'Rich text' }).click();
  let rich = page.getByLabel('Rich text editor');
  const first = rich.locator('li').first();
  await first.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.type('three');
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue('- one\n- three\n- two');
  await page.getByRole('button', { name: 'Rich text' }).click();
  rich = page.getByLabel('Rich text editor');
  const middle = rich.locator('li').nth(1);
  await middle.fill('');
  await page.keyboard.press('Backspace');
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue('- one\n- two');
});

test('rich text preserves read-only table and HTML source', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  const original =
    '# Title\n\nText.\n\n| a | b |\n| - | - |\n\n<div>raw</div>\n';
  await editor.fill(original);
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  const paragraph = rich.locator('[contenteditable="true"]').nth(1);
  await expect(paragraph).toHaveText('Text.');
  await paragraph.fill('Changed.');
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue(
    '# Title\n\nChanged.\n\n| a | b |\n| - | - |\n\n<div>raw</div>\n',
  );
});

test('rich text preserves escaped Markdown characters', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('A \\* road.');
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  const paragraph = rich.locator('[contenteditable="true"]').first();
  await expect(paragraph).toHaveText('A * road.');
  await paragraph.fill('A * road today.');
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue('A \\* road today.');
});

test('rich text keyboard shortcuts apply bold and italic', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('A road.');
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  const paragraph = rich.locator('[contenteditable="true"]').first();
  await paragraph.focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+b');
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue('**A road.**');
});

test('rich text preserves backticks inside inline code', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('A ``a`b`` road.');
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  const paragraph = rich.locator('[contenteditable="true"]').first();
  await expect(paragraph).toHaveText('A a`b road.');
  await paragraph.focus();
  await paragraph.evaluate((element) => {
    element.innerHTML = 'A <code>a`b</code> road today.';
  });
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue('A ``a`b`` road today.');
});

test('rich text preserves ordered list start numbers', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('3. one\n4. two');
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  const first = rich.locator('li').first();
  await first.fill('first');
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue('3. first\n4. two');
});

test('rich text escapes paragraph markers at line starts', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('\\- not a list');
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  const paragraph = rich.locator('[contenteditable="true"]').first();
  await expect(paragraph).toHaveText('- not a list');
  await paragraph.fill('- still prose');
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue('\\- still prose');
});

test('deep heading levels render in preview and rich text', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('#### Four\n\n##### Five\n\n###### Six');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByRole('heading', { level: 4, name: 'Four' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 5, name: 'Five' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 6, name: 'Six' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  await expect(rich.locator('h4')).toHaveText('Four');
  await expect(rich.locator('h5')).toHaveText('Five');
  await expect(rich.locator('h6')).toHaveText('Six');
});

test('panel separators resize and persist widths', async ({ page }) => {
  await onboard(page);
  const binder = page.getByRole('navigation', { name: 'Manuscript' });
  const before = await binder.boundingBox();
  expect(before).not.toBeNull();
  const splitter = page.getByRole('separator', {
    name: 'Resize manuscript panel',
  });
  await splitter.focus();
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(async () => (await binder.boundingBox())?.width ?? 0)
    .toBeGreaterThan(before?.width ?? 0);
  const widened = await binder.boundingBox();
  await page.reload();
  const reloaded = await page
    .getByRole('navigation', { name: 'Manuscript' })
    .boundingBox();
  expect(reloaded?.width).toBe(widened?.width);
});

test('writing statistics track today and the current streak', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('one two three four five');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await expect(page.getByText('5 words today')).toBeVisible();
  await expect(page.getByText('1-day streak')).toBeVisible();
  await expect(page.getByText('5 words this month')).toBeVisible();
  const stats = page.getByRole('region', { name: 'Writing statistics' });
  await expect(stats).toContainText('Today');
  await expect(stats).toContainText('5 words');
  await expect(stats).toContainText('1 day');
  await expect(page.getByRole('list', { name: 'Last seven days' }).locator('li')).toHaveCount(7);
  const calendar = page.getByRole('grid', { name: 'Writing calendar' });
  const todayCell = calendar.getByRole('gridcell', { name: /5 words/ });
  await expect(todayCell).toBeVisible();
  await todayCell.click();
  await expect(page.getByTestId('calendar-detail')).toContainText('5 words');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export history' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('istorya-writing-history.csv');
  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(page.getByRole('button', { name: 'Next month' })).toBeEnabled();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(calendar.getByRole('gridcell', { name: /5 words/ })).toBeVisible();
  const stored = await page.evaluate(() => {
    const raw = window.localStorage.getItem('istorya.writingHistory.v2');
    return raw
      ? (JSON.parse(raw) as Record<string, Record<string, number>>)
      : {};
  });
  const histories = Object.values(stored);
  expect(histories).toHaveLength(1);
  expect(Object.values(histories[0] ?? {})).toContain(5);
  await page.reload();
  await expect(page.getByText('5 words today')).toBeVisible();
  await expect(page.getByText('1-day streak')).toBeVisible();
  await expect(page.getByText('5 words this month')).toBeVisible();
});

test('daily word goal tracks saved words', async ({ page }) => {
  await onboard(page);
  await page.getByLabel('Daily word goal').fill('10');
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('one two three four five');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await expect(page.getByText('5 / 10 today')).toBeVisible();
  await page.reload();
  await expect(page.getByText('5 / 10 today')).toBeVisible();
});

test('editor mode choice persists across reloads', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Rich text' }).click();
  await expect(page.getByLabel('Rich text editor')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Rich text editor')).toBeVisible();
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(page.getByLabel('Manuscript text')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Manuscript text')).toBeVisible();
});

test('typewriter scrolling centers the caret and persists', async ({ page }) => {
  await onboard(page);
  const typewriter = page.getByLabel('Typewriter scrolling');
  await typewriter.check();
  const editor = page.getByLabel('Manuscript text');
  await editor.fill(
    Array.from({ length: 80 }, (_value, index) => `line ${index + 1}`).join(
      '\n',
    ),
  );
  await editor.click();
  await page.keyboard.press('Control+End');
  await expect
    .poll(async () => editor.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByLabel('Typewriter scrolling')).toBeChecked();
});

test('focus mode highlights only the active rich-text block', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('First paragraph.\n\nSecond paragraph.');
  await page.getByRole('button', { name: 'Rich text' }).click();
  await page.getByRole('button', { name: 'Focus mode' }).click();
  const rich = page.getByLabel('Rich text editor');
  const paragraphs = rich.locator('[contenteditable="true"]');
  await paragraphs.nth(0).focus();
  await expect(paragraphs.nth(0)).toHaveCSS('opacity', '1');
  await expect(paragraphs.nth(1)).toHaveCSS('opacity', '0.45');
});

test('focus mode highlights the current source paragraph', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('First paragraph.\n\nSecond paragraph.');
  await page.getByRole('button', { name: 'Focus mode' }).click();
  await editor.focus();
  await page.keyboard.press('Control+End');
  await expect(page.locator('.source-highlight mark')).toHaveText(
    'Second paragraph.',
  );
});

test('named layouts restore panel widths across reloads', async ({ page }) => {
  await onboard(page);
  const binder = page.getByRole('navigation', { name: 'Manuscript' });
  const splitter = page.getByRole('separator', {
    name: 'Resize manuscript panel',
  });
  await splitter.focus();
  await page.keyboard.press('ArrowRight');
  const widened = (await binder.boundingBox())?.width ?? 0;
  await page.getByLabel('Layout name').fill('Wide binder');
  await page.getByRole('button', { name: 'Save layout' }).click();
  await splitter.dblclick();
  await expect
    .poll(async () => (await binder.boundingBox())?.width ?? 0)
    .not.toBe(widened);
  await page.getByRole('button', { name: 'Apply Wide binder' }).click();
  await expect
    .poll(async () => (await binder.boundingBox())?.width ?? 0)
    .toBe(widened);
  await page.reload();
  await page.getByRole('button', { name: 'Apply Wide binder' }).click();
  await expect
    .poll(async () => (await binder.boundingBox())?.width ?? 0)
    .toBe(widened);
});

test('split view shows source and preview together', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('A **bold** road.');
  await page.getByRole('button', { name: 'Split' }).click();
  await expect(page.getByLabel('Manuscript text')).toBeVisible();
  const preview = page.getByLabel('Markdown preview');
  await expect(preview.locator('strong')).toHaveText('bold');
  await editor.fill('A **salty** road.');
  await expect(preview.locator('strong')).toHaveText('salty');
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByLabel('Markdown preview')).toBeHidden();
});

test('documents open in tabs and switch or close', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Add chapter to Book One' }).click();
  await page.getByLabel('Chapter title').fill('Chapter Two');
  await page.getByRole('button', { name: 'Add chapter', exact: true }).click();
  await page.getByRole('button', { name: /^Chapter Two/ }).click();
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('Second chapter text.');
  await page.keyboard.press('Control+s');
  await expect(page.getByRole('tab', { name: 'Chapter One' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Chapter Two' })).toBeVisible();
  await page.getByRole('tab', { name: 'Chapter One' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Chapter Two' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('tab', { name: 'Chapter One' }).click();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await page.getByRole('tab', { name: 'Chapter Two' }).click();
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'Second chapter text.',
  );
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Chapter Two' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Chapter Two' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'Second chapter text.',
  );
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'Second chapter text.',
  );
  await page.getByRole('button', { name: 'Close Chapter Two' }).click();
  await expect(page.getByRole('tab', { name: 'Chapter Two' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
});

test('version history previews and restores an older body', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('First version.');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await editor.fill('Second version.');
  await page.getByRole('button', { name: 'Version history' }).click();
  const views = page.getByRole('button', { name: /^View version from/ });
  await expect(views).toHaveCount(1);
  await views.first().click();
  const preview = page.getByRole('region', { name: 'Version preview' });
  await expect(preview).toContainText('First version.');
  await preview.getByRole('button', { name: 'Changes' }).click();
  await expect(preview.locator('.version-diff-added')).toHaveText('+First version.');
  await expect(preview.locator('.version-diff-removed')).toHaveText('-Second version.');
  await page.getByRole('button', { name: 'Restore this version' }).click();
  await expect(page.getByLabel('Manuscript text')).toHaveValue('First version.');
});

test('search type operator filters manuscript documents', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('maps of the salt road');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await page.getByRole('button', { name: 'Search project' }).click();
  const input = page.getByLabel('Search project text');
  await input.fill('type:chapter maps');
  await expect(page.locator('.search-hit', { hasText: 'Chapter One' })).toBeVisible();
  await input.fill('type:scene maps');
  await expect(page.getByText('No matches in this project.')).toBeVisible();
  await input.fill('title:maps');
  await expect(page.getByText('No matches in this project.')).toBeVisible();
  await input.fill('body:maps');
  await expect(page.locator('.search-hit', { hasText: 'Chapter One' })).toBeVisible();
});

test('keyboard shortcut help opens and closes', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Ctrl+S');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('low resource mode persists and marks the workspace', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByRole('checkbox', { name: 'Low resource mode' }).check();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.workspace-shell.low-resource')).toBeVisible();
  await page.reload();
  await expect(page.locator('.workspace-shell.low-resource')).toBeVisible();
});

test('manual integrity check reports a healthy project', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Check integrity' }).click();
  await expect(page.getByText('Integrity check passed.')).toBeVisible();
});

test('the appbar save button commits an edited document', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('A saved road.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await page.reload();
  await expect(page.getByLabel('Manuscript text')).toHaveValue('A saved road.');
});

test('exports the manuscript as one Markdown file', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('The salt road.');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('the-salt-road-manuscript.md');
});

test('imports Markdown files as chapters', async ({ page }) => {
  await onboard(page);
  await page
    .getByLabel('Import manuscript files')
    .setInputFiles([
      'e2e/fixtures/import-sample.md',
      'e2e/fixtures/import-two.md',
    ]);
  await expect(page.getByRole('dialog', { name: 'Import structure proposal' })).toBeVisible();
  await page.getByRole('button', { name: 'Approve import' }).click();
  await expect(
    page.getByRole('heading', { name: 'import-two' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Imported/ }),
  ).toBeVisible();
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'Second imported body.\n',
  );
});

test('print action switches to preview and calls print', async ({ page }) => {
  await onboard(page);
  await page.evaluate(() => {
    (window as unknown as { printed?: boolean }).printed = false;
    window.print = () => {
      (window as unknown as { printed?: boolean }).printed = true;
    };
  });
  await page.getByRole('button', { name: 'Print / PDF' }).click();
  await expect(page.getByLabel('Markdown preview')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => Boolean((window as unknown as { printed?: boolean }).printed)))
    .toBe(true);
});

test('exports the project as DOCX', async ({ page }) => {
  await onboard(page);
  await page.getByLabel('Manuscript text').fill('A **bold** road.');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export DOCX' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('the-salt-road.docx');
  const path = await download.path();
  if (!path) {
    throw new Error('DOCX download has no path');
  }
  const { readFileSync } = await import('node:fs');
  const entries = unzipSync(new Uint8Array(readFileSync(path)));
  const xml = strFromU8(entries['word/document.xml'] ?? new Uint8Array());
  expect(xml).toContain('A ');
  expect(xml).toContain('<w:b/>');
  expect(xml).toContain('bold');
});

test('exports the project as EPUB', async ({ page }) => {
  await onboard(page);
  await page.getByLabel('Manuscript text').fill('A **bold** road.');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export EPUB' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('the-salt-road.epub');
  const path = await download.path();
  if (!path) {
    throw new Error('EPUB download has no path');
  }
  const { readFileSync } = await import('node:fs');
  const entries = unzipSync(new Uint8Array(readFileSync(path)));
  expect(Object.keys(entries)[0]).toBe('mimetype');
  expect(strFromU8(entries.mimetype ?? new Uint8Array())).toBe(
    'application/epub+zip',
  );
  const chapter = strFromU8(entries['OEBPS/chapter.xhtml'] ?? new Uint8Array());
  expect(chapter).toContain('<strong>bold</strong>');
});

test('exports the project as HTML', async ({ page }) => {
  await onboard(page);
  await page.getByLabel('Manuscript text').fill('A **salty** road.');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export HTML' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('the-salt-road.html');
});

test('exports the project as PDF', async ({ page }) => {
  await onboard(page);
  await page.getByLabel('Manuscript text').fill('A **salty** road.');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PDF', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('the-salt-road.pdf');
  const path = await download.path();
  if (!path) {
    throw new Error('PDF download has no path');
  }
  const { readFileSync } = await import('node:fs');
  expect(readFileSync(path).subarray(0, 4).toString()).toBe('%PDF');
});

test('imports an HTML file as a Markdown chapter', async ({ page }) => {
  await onboard(page);
  await page
    .getByLabel('Import manuscript files')
    .setInputFiles('e2e/fixtures/import-html.html');
  await page.getByRole('button', { name: 'Approve import' }).click();
  await expect(page.getByRole('heading', { name: 'Imported HTML' })).toBeVisible();
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'A **bold** road.\n\n- one\n- two\n',
  );
});

test('imports a DOCX file as a Markdown chapter', async ({ page }) => {
  await onboard(page);
  await page
    .getByLabel('Import manuscript files')
    .setInputFiles('e2e/fixtures/import-sample.docx');
  await page.getByRole('button', { name: 'Approve import' }).click();
  await expect(
    page.getByRole('heading', { name: 'import-sample' }),
  ).toBeVisible();
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'Imported DOCX **bold**.\n',
  );
});

test('imports an EPUB file as a Markdown chapter', async ({ page }) => {
  await onboard(page);
  await page
    .getByLabel('Import manuscript files')
    .setInputFiles('e2e/fixtures/import-sample.epub');
  await page.getByRole('button', { name: 'Approve import' }).click();
  await expect(
    page.getByRole('heading', { name: 'Chapter', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'Body from EPUB.\n',
  );
});

test('imports TXT, RTF, and ODT files as Markdown chapters', async ({ page }) => {
  await onboard(page);
  const odt = zipSync({
    mimetype: strToU8('application/vnd.oasis.opendocument.text'),
    'content.xml': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<office:document-content
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
  <office:body><office:text>
    <text:h text:outline-level="1">ODT Title</text:h>
    <text:p>ODT body.</text:p>
  </office:text></office:body>
</office:document-content>`),
  });
  await page.getByLabel('Import manuscript files').setInputFiles([
    {
      name: 'import-txt.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Plain text body.'),
    },
    {
      name: 'import-rtf.rtf',
      mimeType: 'application/rtf',
      buffer: Buffer.from('{\\rtf1\\ansi A \\b bold\\b0\\par Second line.}'),
    },
    {
      name: 'import-odt.odt',
      mimeType: 'application/vnd.oasis.opendocument.text',
      buffer: Buffer.from(odt),
    },
  ]);
  await page.getByRole('button', { name: 'Approve import' }).click();
  await expect(page.getByRole('heading', { name: 'ODT Title' })).toBeVisible();
  await expect(page.getByLabel('Manuscript text')).toHaveValue('ODT body.');
  await page.getByRole('button', { name: /^import-txt/ }).click();
  await expect(page.getByLabel('Manuscript text')).toHaveValue('Plain text body.');
  await page.getByRole('button', { name: /^import-rtf/ }).click();
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'A bold\n\nSecond line.',
  );
});

test('imports a PDF file as a Markdown chapter', async ({ page }) => {
  await onboard(page);
  const pdf = buildTextPdf('PDF Import', [{ text: 'PDF body.' }]);
  await page.getByLabel('Import manuscript files').setInputFiles({
    name: 'import-pdf.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(pdf),
  });
  await page.getByRole('button', { name: 'Approve import' }).click();
  await expect(page.getByRole('heading', { name: 'import-pdf' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByLabel('Manuscript text')).toHaveValue(/PDF Import/);
  await expect(page.getByLabel('Manuscript text')).toHaveValue(/PDF body\./);
});

test('custom save shortcut applies to source and rich modes', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  await page.getByRole('button', { name: 'Change save shortcut' }).click();
  await page.keyboard.press('Control+Alt+s');
  await expect(page.getByRole('dialog')).toContainText('Ctrl+Alt+S');
  await page.getByRole('button', { name: 'Close keyboard shortcuts' }).click();
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('A custom shortcut.');
  await page.keyboard.press('Control+Alt+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await page.reload();
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  await expect(page.getByRole('dialog')).toContainText('Ctrl+Alt+S');
  await page.getByRole('button', { name: 'Close keyboard shortcuts' }).click();
  await page.getByRole('button', { name: 'Rich text' }).click();
  const rich = page.getByLabel('Rich text editor');
  const paragraph = rich.locator('[contenteditable="true"]').first();
  await paragraph.fill('A rich shortcut.');
  await page.keyboard.press('Control+Alt+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
});

test('custom bold shortcut applies in source mode', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  await page.getByRole('button', { name: 'Change bold shortcut' }).click();
  await page.keyboard.press('Control+Alt+b');
  await page.getByRole('button', { name: 'Close keyboard shortcuts' }).click();
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('A road.');
  await editor.focus();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+Alt+b');
  await expect(editor).toHaveValue('**A road.**');
});

test('custom link shortcut persists', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  await page.getByRole('button', { name: 'Change link shortcut' }).click();
  await page.keyboard.press('Control+Alt+k');
  await page.getByRole('button', { name: 'Close keyboard shortcuts' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
  await expect(page.getByRole('dialog')).toContainText('Ctrl+Alt+K');
});

test('rich text edits table cells and preserves the separator row', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('| a | b |\n| --- | --- |\n| 1 | 2 |');
  await page.getByRole('button', { name: 'Rich text' }).click();
  const table = page.getByLabel('Rich text editor').locator('table');
  await expect(table.locator('th')).toHaveText(['a', 'b']);
  await table.locator('td').first().fill('one');
  await page.getByRole('button', { name: 'Add column' }).click();
  await page.getByRole('button', { name: 'Add row' }).click();
  await table.locator('tbody td').last().click();
  await page.getByRole('button', { name: 'Delete row' }).click();
  await table.locator('th').last().click();
  await page.getByRole('button', { name: 'Delete column' }).click();
  await page.getByRole('button', { name: 'Source' }).click();
  await expect(editor).toHaveValue(
    '| a | b |\n| --- | --- |\n| one | 2 |',
  );
});

test('the reload-from-disk action reports no external changes', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('Saved locally.');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await page.getByRole('button', { name: 'Reload from disk' }).click();
  await expect(page.getByText('No external changes.')).toBeVisible();
  await expect(page.getByLabel('Manuscript text')).toHaveValue('Saved locally.');
});

test('canon branches can be created and made default', async ({ page }) => {
  await onboard(page);
  await expect(page.getByText('Main (default)')).toBeVisible();
  await page.getByLabel('Canon branch name').fill('Alternate history');
  await page.getByRole('button', { name: 'Add canon' }).click();
  await expect(
    page.locator('.layout-list span').filter({ hasText: /^Alternate history$/ }),
  ).toBeVisible();
  await page.getByLabel('Parent canon branch').selectOption({
    label: 'Alternate history',
  });
  await page.getByLabel('Canon branch name').fill('Alternate coda');
  await page.getByRole('button', { name: 'Add canon' }).click();
  await expect(page.getByText('Alternate coda · child of Alternate history')).toBeVisible();
  await page.getByRole('button', { name: 'Set Alternate history as default' }).click();
  await expect(page.getByText('Alternate history (default)')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Alternate history (default)')).toBeVisible();
});

test('editor typography and mirrored panels persist', async ({ page }) => {
  await onboard(page);
  await page.getByLabel('Font').selectOption('serif');
  await page.getByLabel('Panel arrangement').check();
  await expect(page.locator('.panels')).toHaveClass(/is-mirrored/);
  await expect
    .poll(() =>
      page.locator('.editor-pane').evaluate((element) =>
        getComputedStyle(element).getPropertyValue('--editor-font').trim(),
      ),
    )
    .toContain('Georgia');
  await page.reload();
  await expect(page.locator('.panels')).toHaveClass(/is-mirrored/);
  await expect
    .poll(() =>
      page.locator('.editor-pane').evaluate((element) =>
        getComputedStyle(element).getPropertyValue('--editor-font').trim(),
      ),
    )
    .toContain('Georgia');
});

test('document status is editable and survives reload', async ({ page }) => {
  await onboard(page);
  const status = page.getByLabel('Status');
  await status.fill('Revision');
  await status.press('Enter');
  await expect(page.getByText('Status saved.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Status')).toHaveValue('Revision');
});

test('the project backup action downloads a backup', async ({ page }) => {
  await onboard(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Back up database' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('the-salt-road-backup.json');
  await expect(page.getByText('Backup saved to the-salt-road-backup.json.')).toBeVisible();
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

  await page.getByRole('button', { name: 'Search project' }).click();
  const input = page.getByLabel('Search project text');
  await input.fill('maps');

  const hit = page.locator('.search-hit', { hasText: 'Maps and borders' });
  await expect(hit).toBeVisible();
  await input.focus();
  await page.keyboard.press('ArrowDown');
  await expect(hit).toBeFocused();
  await page.getByRole('button', { name: 'Scenes' }).click();
  await expect(page.getByText('No manuscript results for this type.')).toBeVisible();
  await page.getByRole('button', { name: 'Chapters' }).click();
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

  await page.getByRole('button', { name: 'Add runtime' }).click();
  await expect(page.getByText(/Ollama · ollama · http:\/\/127\.0\.0\.1:11434 · 0 models/)).toBeVisible();

  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByLabel('Manuscript text')).toBeVisible();
});

test('focus mode hides the side panels until Escape', async ({ page }) => {
  await onboard(page);
  const binder = page.getByRole('navigation', { name: 'Manuscript' });
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  await expect(binder).toBeVisible();
  await expect(inspector).toBeVisible();

  await page.getByRole('button', { name: 'Focus mode' }).click();
  await expect(binder).toBeHidden();
  await expect(inspector).toBeHidden();
  await expect(page.getByLabel('Manuscript text')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(binder).toBeVisible();
  await expect(inspector).toBeVisible();

  await page.keyboard.press('Control+Shift+F');
  await expect(binder).toBeHidden();
  await page.keyboard.press('Control+Shift+F');
  await expect(binder).toBeVisible();
});

test('panel visibility persists across reloads', async ({ page }) => {
  await onboard(page);
  const binder = page.getByRole('navigation', { name: 'Manuscript' });
  const inspector = page.getByRole('complementary', { name: 'Inspector' });

  await page.getByRole('button', { name: 'Binder', exact: true }).click();
  await expect(binder).toBeHidden();
  await expect(inspector).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await expect(binder).toBeHidden();
  await expect(inspector).toBeVisible();

  await page.getByRole('button', { name: 'Binder', exact: true }).click();
  await expect(binder).toBeVisible();
  await page.getByRole('button', { name: 'Inspector', exact: true }).click();
  await expect(inspector).toBeHidden();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await expect(binder).toBeVisible();
  await expect(inspector).toBeHidden();

  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(binder).toBeVisible();
  await expect(inspector).toBeVisible();
});

test('bold and italic shortcuts wrap the editor selection', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('salt road');
  await editor.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(0, 4);
  });
  await page.keyboard.press('Control+b');
  await expect(editor).toHaveValue('**salt** road');
  await page.keyboard.press('Control+i');
  await expect(editor).toHaveValue('***salt*** road');
  await page.keyboard.press('Control+Alt+2');
  await expect(editor).toHaveValue('## ***salt*** road');
});

test('formatting toolbar wraps the editor selection', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('salt road');
  await editor.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(0, 4);
  });
  const toolbar = page.getByRole('toolbar', { name: 'Markdown formatting' });
  await toolbar.getByRole('button', { name: 'Bold' }).click();
  await expect(editor).toHaveValue('**salt** road');
  await toolbar.getByRole('button', { name: 'Bold' }).click();
  await expect(editor).toHaveValue('salt road');
  await toolbar.getByRole('button', { name: 'Bullet list' }).click();
  await expect(editor).toHaveValue('- salt road');
  await toolbar.getByRole('button', { name: 'Bullet list' }).click();
  await expect(editor).toHaveValue('salt road');
  await toolbar.getByRole('button', { name: 'Numbered list' }).click();
  await expect(editor).toHaveValue('1. salt road');
  await editor.fill('salt road');
  await toolbar.getByRole('button', { name: 'Blockquote' }).click();
  await expect(editor).toHaveValue('> salt road');
  await editor.fill('salt road');
  await editor.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(0, 4);
  });
  await toolbar.getByRole('button', { name: 'Inline code' }).click();
  await expect(editor).toHaveValue('`salt` road');
  await editor.fill('**salt** and `road`');
  await editor.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(0, 20);
  });
  await toolbar.getByRole('button', { name: 'Clear formatting' }).click();
  await expect(editor).toHaveValue('salt and road');
  await editor.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(0, 4);
  });
  await toolbar.getByRole('button', { name: 'Strikethrough' }).click();
  await expect(editor).toHaveValue('~~salt~~ and road');
});

test('editor shows words written in the current session', async ({ page }) => {
  await onboard(page);
  await page.getByLabel('Manuscript text').fill('one two three');
  await expect(page.getByText('+3 this session')).toBeVisible();
  await page.getByLabel('Session word goal').fill('5');
  await expect(page.getByText('+3 this session · 3 / 5 goal')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Session goal progress' })).toBeVisible();
  await page.getByLabel('Manuscript text').fill('one two three four five six');
  await expect(page.getByText('+6 this session · 6 / 5 goal met')).toBeVisible();
  await page.getByRole('button', { name: 'Clear goal' }).click();
  await expect(page.getByLabel('Session word goal')).toHaveValue('');
});
