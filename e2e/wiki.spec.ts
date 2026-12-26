import { expect, test, type Page } from '@playwright/test';

const ROOT = '/tmp/istorya-wiki-e2e';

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

test('wiki entries, profile fields, and relationships survive reloads', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();

  await page.locator('.wiki-type-button', { hasText: 'Character' }).click();
  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Mara Venn');
  await page.getByRole('button', { name: 'Create entry' }).click();

  await expect(page.getByRole('heading', { name: 'Mara Venn' })).toBeVisible();
  await page.getByLabel('Summary').fill('A cartographer who maps the salt road.');
  await page
    .getByLabel('Personality')
    .fill('Watchful, dry-humored, and unwilling to trust a map she did not draw.');
  await page.getByRole('button', { name: 'Save entity' }).first().click();
  await expect(page.getByText('Entity saved.')).toBeVisible();

  await page.locator('.wiki-type-button', { hasText: 'Location' }).click();
  await page.getByRole('button', { name: 'New Location' }).click();
  await page.getByLabel('Entry name').fill('The Salt Road');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await expect(page.getByRole('heading', { name: 'The Salt Road' })).toBeVisible();

  await page.getByLabel('Kind').fill('located on');
  await page.getByRole('region', { name: 'Relationships' }).getByLabel('Label').fill('Cartography');
  await page.getByRole('button', { name: 'Add relationship' }).click();
  await expect(page.getByText('Relationship added.')).toBeVisible();
  await expect(page.getByText('The Salt Road → Mara Venn')).toBeVisible();

  await page.getByRole('button', { name: 'Graph', exact: true }).click();
  await page.locator('.graph-edge-hit').first().click({ force: true });
  const relationshipPanel = page.getByRole('complementary', {
    name: 'Selected relationship',
  });
  await relationshipPanel.getByLabel('Kind').fill('travels along');
  await relationshipPanel.getByRole('button', { name: 'Save relationship' }).click();
  await page.locator('.graph-edge-hit').first().click({ force: true });
  await expect(relationshipPanel.getByLabel('Kind')).toHaveValue('travels along');

  await page.getByRole('button', { name: 'Write', exact: true }).click();
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('Mara Venn maps the salt road.');
  await editor.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(0, 9);
  });
  await page
    .getByLabel('Entity to link')
    .selectOption({ label: 'Mara Venn · Character' });
  await page.keyboard.press('Control+k');
  await expect(editor).toHaveValue(/^\[Mara Venn\]\(istorya:\/\/entity\//);
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await expect(
    page.getByRole('region', { name: 'Entity links' }).getByRole('button', {
      name: /Mara Venn/,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Search project' }).click();
  await page.getByLabel('Search project text').fill('dry-humored');
  await expect(page.locator('.search-group-title', { hasText: 'Wiki' })).toBeVisible();
  await page
    .locator('.search-group', { hasText: 'Wiki' })
    .getByRole('button', { name: /Mara Venn/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Mara Venn' })).toBeVisible();
  await expect(page.getByLabel('Personality')).toHaveValue(
    'Watchful, dry-humored, and unwilling to trust a map she did not draw.',
  );
  await expect(
    page.getByRole('region', { name: 'Mentions' }).getByText('Chapter One'),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Mentions' }).getByText(/maps the salt road/),
  ).toBeVisible();

  const references = page.getByRole('region', { name: 'References' });
  await references.getByLabel('Type').selectOption('url');
  await references.getByLabel('Target').fill('https://example.invalid/map');
  await references.getByLabel('Label').fill('Map source');
  await page.getByRole('button', { name: 'Add reference' }).click();
  await expect(page.getByText('Reference added.')).toBeVisible();
  await expect(page.getByText('https://example.invalid/map')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await page
    .getByRole('region', { name: 'Entity links' })
    .getByRole('button', { name: /Mara Venn/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Mara Venn' })).toBeVisible();

  await expect(page.getByLabel('Personality')).toHaveValue(
    'Watchful, dry-humored, and unwilling to trust a map she did not draw.',
  );
  await expect(page.getByText('The Salt Road → Mara Venn')).toBeVisible();
  await expect(page.getByText('https://example.invalid/map')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Mentions' }).getByText('Chapter One'),
  ).toBeVisible();
});

test('deleting an entry removes relationships and keeps manuscript prose', async ({
  page,
}) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();

  await page.locator('.wiki-type-button', { hasText: 'Character' }).click();
  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Keeper');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await expect(page.getByRole('heading', { name: 'Keeper' })).toBeVisible();

  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Warden');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await expect(page.getByRole('heading', { name: 'Warden' })).toBeVisible();
  await page.getByLabel('Kind').fill('protects');
  await page.getByRole('button', { name: 'Add relationship' }).click();
  await expect(page.getByText('Warden → Keeper')).toBeVisible();

  await page.getByRole('button', { name: 'Write', exact: true }).click();
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('The Keeper still walks the salt road.');
  await editor.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(4, 10);
  });
  await page.getByLabel('Entity to link').selectOption({ label: 'Keeper · Character' });
  await page.keyboard.press('Control+k');
  await expect(editor).toHaveValue(/^The \[Keeper\]\(istorya:\/\/entity\//);
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');

  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-entity-button', { hasText: 'Keeper' }).click();
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await page
    .getByLabel('Links in manuscript')
    .selectOption({ label: 'Remove link markup, keep labels' });
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page.getByText(/Deleted Keeper\./)).toBeVisible();
  await expect(page.locator('.wiki-entity-button', { hasText: 'Keeper' })).toHaveCount(0);

  await page.locator('.wiki-entity-button', { hasText: 'Warden' }).click();
  await expect(page.getByText('Warden → Keeper')).toHaveCount(0);

  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await expect(editor).toHaveValue('The Keeper still walks the salt road.');
});

test('child canon branches inherit parent entries and override by name', async ({
  page,
}) => {
  await onboard(page);
  await page.getByLabel('Canon branch name').fill('Alternate');
  await page.getByRole('button', { name: 'Add canon' }).click();
  await page.getByLabel('Canon branch name').fill('Alternate Coda');
  await page.getByLabel('Parent canon branch').selectOption({ label: 'Alternate' });
  await page.getByRole('button', { name: 'Add canon' }).click();

  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Character' }).click();
  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Shared');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await page
    .locator('.wiki-identity')
    .getByLabel('Canon branch')
    .selectOption({ label: 'Alternate' });
  await page.getByRole('button', { name: 'Save entity' }).first().click();
  await expect(page.getByText('Entity saved.')).toBeVisible();

  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Shared');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await page
    .locator('.wiki-identity')
    .getByLabel('Canon branch')
    .selectOption({ label: 'Alternate Coda' });
  await page.getByRole('button', { name: 'Save entity' }).first().click();
  await expect(page.getByText('Entity saved.')).toBeVisible();

  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Only Child');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await page
    .locator('.wiki-identity')
    .getByLabel('Canon branch')
    .selectOption({ label: 'Alternate Coda' });
  await page.getByRole('button', { name: 'Save entity' }).first().click();
  await expect(page.getByText('Entity saved.')).toBeVisible();

  await page.getByLabel('Canon filter').selectOption({ label: 'Alternate Coda' });
  await expect(
    page.locator('.wiki-entity-button', { hasText: 'Shared' }),
  ).toHaveCount(1);
  await expect(
    page.locator('.wiki-entity-button', { hasText: 'Only Child' }),
  ).toBeVisible();

  await page.getByLabel('Canon filter').selectOption({ label: 'Alternate' });
  await expect(
    page.locator('.wiki-entity-button', { hasText: 'Shared' }),
  ).toHaveCount(1);
  await expect(
    page.locator('.wiki-entity-button', { hasText: 'Only Child' }),
  ).toHaveCount(0);
});

test('an entity can be assigned to a canon branch', async ({ page }) => {
  await onboard(page);
  await page.getByLabel('Canon branch name').fill('Alternate');
  await page.getByRole('button', { name: 'Add canon' }).click();
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Character' }).click();
  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Canon Mara');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await page.getByLabel('Canon branch').selectOption({ label: 'Alternate' });
  await page.getByRole('button', { name: 'Save entity' }).first().click();
  await expect(page.getByText('Entity saved.')).toBeVisible();
  await expect(
    page.locator('.wiki-identity').getByLabel('Canon branch').locator('option:checked'),
  ).toHaveText('Alternate');

  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Canon Other');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await page.getByRole('region', { name: 'Relationships' }).getByLabel('Kind').fill('rival');
  await page
    .getByRole('region', { name: 'Relationships' })
    .getByLabel('Start date')
    .fill('1200-01-01');
  await page
    .getByRole('region', { name: 'Relationships' })
    .getByLabel('End date')
    .fill('1210-01-01');
  await page
    .getByRole('region', { name: 'Relationships' })
    .getByLabel('Reveal conditions (JSON)')
    .fill('{"chapterId":"chapter-one"}');
  await page
    .getByRole('region', { name: 'Relationships' })
    .getByLabel('Canon branch')
    .selectOption({ label: 'Alternate' });
  await page.getByRole('button', { name: 'Add relationship' }).click();
  await expect(page.getByText('Canon: Alternate')).toBeVisible();
  await expect(page.getByText('1200-01-01 to 1210-01-01')).toBeVisible();
  await expect(
    page.getByText('Reveal: {"chapterId":"chapter-one"}'),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Delete relationship with Canon Mara' })
    .click();
  await expect(page.getByText('Canon: Alternate')).toHaveCount(0);
  await page.getByLabel('Canon filter').selectOption({ label: 'Alternate' });
  await expect(
    page.locator('.wiki-entity-button', { hasText: 'Canon Mara' }),
  ).toBeVisible();
  await expect(
    page.locator('.wiki-entity-button', { hasText: 'Canon Other' }),
  ).toBeHidden();
  await page.getByLabel('Canon filter').selectOption({ label: 'All canon' });

  await page.reload();
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Character' }).click();
  await page.locator('.wiki-entity-button', { hasText: 'Canon Mara' }).click();
  await expect(
    page.locator('.wiki-identity').getByLabel('Canon branch').locator('option:checked'),
  ).toHaveText('Alternate');
});

test('custom field definitions build a type and survive reloads', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.getByRole('button', { name: 'New entity type' }).click();
  await page.getByLabel('Type name').fill('Ship');
  await page.getByLabel('Description').fill('A vessel in the salt fleet.');
  await page.getByRole('button', { name: 'Create type' }).click();
  await expect(page.getByText('Add fields below.')).toBeVisible();

  await page.getByRole('button', { name: 'Add field' }).click();
  const fieldForm = page.getByRole('region', { name: 'Field form' });
  await fieldForm.getByLabel('Label').fill('Oars');
  await fieldForm.getByLabel('Field key').fill('oars');
  await fieldForm.getByLabel('Field type').selectOption('number');
  await fieldForm.getByLabel('Section').fill('Rigging');
  await page.getByRole('button', { name: 'Save field' }).click();
  await expect(page.getByText('Field added.')).toBeVisible();
  await expect(page.locator('.wiki-field-row', { hasText: 'Oars' })).toBeVisible();
  await page.getByRole('button', { name: 'Close editor' }).click();

  await page.getByRole('button', { name: 'New entity type' }).click();
  await page.getByLabel('Type name').fill('Sloop');
  await page.getByLabel('Inherit fields from').selectOption({ label: 'Ship' });
  await page.getByRole('button', { name: 'Create type' }).click();
  await expect(page.locator('.wiki-field-row', { hasText: 'Oars' })).toBeVisible();
  await page.locator('.wiki-type-button', { hasText: 'Ship' }).click();

  await page.getByRole('button', { name: 'New Ship' }).click();
  await page.getByLabel('Entry name').fill('Salt Wind');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await expect(page.getByRole('heading', { name: 'Salt Wind' })).toBeVisible();
  await page.getByLabel('Oars').fill('24');
  await page.getByRole('button', { name: 'Save entity' }).first().click();
  await expect(page.getByText('Entity saved.')).toBeVisible();

  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await page.getByRole('button', { name: 'Search project' }).click();
  await page.getByLabel('Search project text').fill('Rigging');
  await expect(
    page
      .locator('.search-group', { hasText: 'Wiki' })
      .getByRole('button', { name: /Salt Wind/ }),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Ship' }).click();
  await page.locator('.wiki-entity-button', { hasText: 'Salt Wind' }).click();
  await expect(page.getByLabel('Oars')).toHaveValue('24');

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page
    .locator('.wiki-field-row', { hasText: 'Oars' })
    .getByRole('button', { name: 'Edit' })
    .click();
  const editForm = page.getByRole('region', { name: 'Field form' });
  await editForm.getByLabel('Label').fill('Oar count');
  await page.getByRole('button', { name: 'Save field' }).click();
  await expect(page.getByText('Field updated.')).toBeVisible();
  await page.getByRole('button', { name: 'Close editor' }).click();

  await expect(page.getByLabel('Oar count')).toHaveValue('24');
});

test('renamed entries offer a Markdown label refresh', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Mara Venn');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await expect(page.getByRole('heading', { name: 'Mara Venn' })).toBeVisible();

  await page.getByRole('button', { name: 'Write', exact: true }).click();
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('Mara Venn');
  await editor.evaluate((element) => {
    const textarea = element as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(0, 9);
  });
  await page
    .getByLabel('Entity to link')
    .selectOption({ label: 'Mara Venn · Character' });
  await page.getByRole('button', { name: 'Insert entity link' }).click();
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');

  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Character' }).click();
  await page.locator('.wiki-entity-button', { hasText: 'Mara Venn' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Mara Ash');
  await page.getByRole('button', { name: 'Save entity' }).first().click();
  await expect(page.getByText('Entity saved.')).toBeVisible();

  await page.getByRole('button', { name: 'Write', exact: true }).click();
  const links = page.getByRole('region', { name: 'Entity links' });
  await expect(links.getByText('Old label: Mara Venn')).toBeVisible();
  await links.getByRole('button', { name: 'Update link labels' }).click();
  await expect(editor).toHaveValue(/^\[Mara Ash\]\(istorya:\/\/entity\//);
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');

  await page.reload();
  await expect(editor).toHaveValue(/^\[Mara Ash\]\(istorya:\/\/entity\//);
  await expect(
    page.getByRole('region', { name: 'Entity links' }).getByRole('button', {
      name: /Mara Ash/,
    }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByLabel('Markdown preview');
  await expect(preview.getByRole('button', { name: 'Mara Ash' })).toBeVisible();
  await preview.getByRole('button', { name: 'Mara Ash' }).click();
  await expect(page.getByRole('heading', { name: 'Mara Ash' })).toBeVisible();
});
