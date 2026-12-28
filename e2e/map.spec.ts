import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from './test-fixtures';

const ROOT = '/tmp/istorya-map-e2e';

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

test('map markers hide hidden entities from readers', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Location' }).click();
  await page.getByRole('button', { name: 'New Location' }).click();
  await page.getByLabel('Entry name').fill('North Ford');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await expect(page.getByRole('heading', { name: 'North Ford' })).toBeVisible();

  await page.locator('.wiki-type-button', { hasText: 'Character' }).click();
  await page.getByRole('button', { name: 'New Character' }).click();
  await page.getByLabel('Entry name').fill('Hidden Camp');
  await page.getByRole('button', { name: 'Create entry' }).click();
  await page.getByLabel('Visibility').selectOption('author_only');
  await page.getByRole('button', { name: 'Save entity' }).first().click();
  await expect(page.getByText('Entity saved.')).toBeVisible();

  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByLabel('New map').fill('Salt Road');
  await page.getByRole('button', { name: 'Create map' }).click();
  await expect(page.getByRole('img', { name: 'Map Salt Road' })).toBeVisible();
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nS8AAAAASUVORK5CYII=',
    'base64',
  );
  await page.getByLabel('Background').setInputFiles({
    name: 'salt-road.png',
    mimeType: 'image/png',
    buffer: image,
  });
  await expect(
    page.getByRole('img', { name: 'Map Salt Road' }).locator('image'),
  ).toHaveCount(1);

  await page.getByLabel('Link entity').selectOption({ label: 'North Ford · Location' });
  await page.getByRole('img', { name: 'Map Salt Road' }).click({ position: { x: 260, y: 220 } });
  await expect(page.getByText('North Ford', { exact: true })).toBeVisible();

  await page.getByLabel('Link entity').selectOption({ label: 'Hidden Camp · Character' });
  await page.getByRole('img', { name: 'Map Salt Road' }).click({ position: { x: 520, y: 320 } });
  await expect(page.getByText('Hidden Camp', { exact: true })).toBeVisible();

  await page.getByLabel('Link entity').selectOption({ label: 'Unlinked marker' });
  await page.getByRole('img', { name: 'Map Salt Road' }).click({ position: { x: 760, y: 420 } });
  await page.getByText('Marker', { exact: true }).click();
  const markerPanel = page.getByRole('complementary', { name: 'Selected marker' });
  await markerPanel.getByLabel('Label').fill('Late Camp');
  await markerPanel.getByLabel('Visibility').selectOption('progression_locked');
  await markerPanel.getByLabel('Reveal chapter').selectOption({ index: 1 });
  await markerPanel.getByRole('button', { name: 'Save marker' }).click();
  await expect(page.getByText('Late Camp', { exact: true })).toBeVisible();

  await page.getByLabel('Viewer').selectOption({ label: 'Reader: Default reader' });
  await expect(page.getByText('North Ford', { exact: true })).toBeVisible();
  await expect(page.getByText('Hidden Camp', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Late Camp', { exact: true })).toHaveCount(0);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export SVG' }).click();
  const download = await downloadPromise;
  const path = await download.path();
  const exported = await readFile(path!, 'utf8');
  expect(exported).toContain('<svg');
  expect(exported).toContain('data:image/png');
  expect(exported).toContain('North Ford');
  expect(exported).not.toContain('Hidden Camp');
  expect(exported).not.toContain('Late Camp');

  const pngPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PNG' }).click();
  const png = await pngPromise;
  const pngBytes = await readFile((await png.path())!);
  expect([...pngBytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);

  const pdfPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export PDF' }).click();
  const pdf = await pdfPromise;
  const pdfBytes = await readFile((await pdf.path())!);
  expect(pdfBytes.subarray(0, 4).toString()).toBe('%PDF');
});

test('map layers hide their markers on the canvas', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Location' }).click();
  await page.getByRole('button', { name: 'New Location' }).click();
  await page.getByLabel('Entry name').fill('North Ford');
  await page.getByRole('button', { name: 'Create entry' }).click();

  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByLabel('New map').fill('Salt Road');
  await page.getByRole('button', { name: 'Create map' }).click();
  await page.getByLabel('New layer').fill('Secrets');
  await page.getByRole('button', { name: 'Add layer' }).click();
  await page.getByRole('button', { name: 'Secrets', exact: true }).click();
  await page.getByLabel('Link entity').selectOption({ label: 'North Ford · Location' });
  await page.getByRole('img', { name: 'Map Salt Road' }).click({ position: { x: 300, y: 240 } });
  await expect(page.getByText('North Ford', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('North Ford', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(page.getByText('North Ford', { exact: true })).toBeVisible();

  await page.getByLabel('Show Secrets').uncheck();
  await expect(page.getByText('North Ford', { exact: true })).toHaveCount(0);
  await page.getByLabel('Show Secrets').check();
  await expect(page.getByText('North Ford', { exact: true })).toBeVisible();

  await page.getByLabel('Blend mode for Secrets').selectOption('multiply');
  await page.getByLabel('Group for Secrets').fill('Hidden routes');
  await page.getByLabel('Group for Secrets').press('Enter');
  await expect(page.getByLabel('Blend mode for Secrets')).toHaveValue('multiply');
  await expect(
    page.getByRole('group', { name: 'Layer group Hidden routes' }),
  ).toBeVisible();
  await page.getByLabel('Show group Hidden routes').uncheck();
  await expect(page.getByText('North Ford', { exact: true })).toHaveCount(0);
  await page.getByLabel('Show group Hidden routes').check();
  await expect(page.getByText('North Ford', { exact: true })).toBeVisible();

  await page.getByText('Export options').click();
  await page.getByLabel('Export layer Secrets').uncheck();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export SVG' }).click();
  const download = await downloadPromise;
  const exported = await readFile((await download.path())!, 'utf8');
  expect(exported).not.toContain('North Ford');
  await page.getByLabel('Export layer Secrets').check();
  const blendedPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export SVG' }).click();
  const blended = await readFile((await (await blendedPromise).path())!, 'utf8');
  expect(blended).toContain('mix-blend-mode:multiply');
});

test('map templates seed layers and grid scale', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByLabel('New map').fill('Harbor');
  await page.getByLabel('Map template').selectOption('city');
  await page.getByRole('button', { name: 'Create map' }).click();
  await expect(page.getByRole('button', { name: 'Districts', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Streets', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Landmarks', exact: true })).toBeVisible();
  await expect(page.getByText('50 m', { exact: true })).toBeVisible();
});

test('maps can nest and navigate between parent and child', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByLabel('New map').fill('Salt Road');
  await page.getByRole('button', { name: 'Create map' }).click();
  await expect(page.getByRole('img', { name: 'Map Salt Road' })).toBeVisible();

  await page.getByLabel('Parent map').selectOption({ label: 'Salt Road' });
  await page.getByLabel('New map').fill('North Reach');
  await page.getByRole('button', { name: 'Create map' }).click();
  await expect(page.getByRole('img', { name: 'Map North Reach' })).toBeVisible();
  await page.getByRole('button', { name: 'Parent: Salt Road' }).click();
  await expect(page.getByRole('img', { name: 'Map Salt Road' })).toBeVisible();
  await page.getByLabel('Child map').selectOption({ label: 'North Reach' });
  await expect(page.getByRole('img', { name: 'Map North Reach' })).toBeVisible();
});

test('map snapshots restore markers after edits', async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await onboard(page);
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Location' }).click();
  await page.getByRole('button', { name: 'New Location' }).click();
  await page.getByLabel('Entry name').fill('North Ford');
  await page.getByRole('button', { name: 'Create entry' }).click();

  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByLabel('New map').fill('Salt Road');
  await page.getByRole('button', { name: 'Create map' }).click();
  await page.getByLabel('Link entity').selectOption({ label: 'North Ford · Location' });
  await page.getByRole('img', { name: 'Map Salt Road' }).click({ position: { x: 300, y: 240 } });
  await expect(page.locator('.map-marker text', { hasText: 'North Ford' })).toBeVisible();

  await page.getByLabel('Snapshot').fill('Baseline');
  await page.getByRole('button', { name: 'Save snapshot' }).click();
  await expect(page.getByText('Baseline', { exact: false })).toBeVisible();

  await page.locator('.map-marker text', { hasText: 'North Ford' }).click();
  await page.getByRole('button', { name: 'Delete marker' }).click();
  await expect(page.locator('.map-marker text', { hasText: 'North Ford' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Compare' }).click();
  const comparison = page.getByRole('region', { name: 'Snapshot comparison' });
  await expect(comparison.getByText('Removed markers')).toBeVisible();
  await expect(comparison.getByText('− North Ford')).toBeVisible();
  await page.getByRole('button', { name: 'Restore layer Base' }).click();
  await expect(page.locator('.map-marker text', { hasText: 'North Ford' })).toBeVisible();

  await page.getByRole('button', { name: 'Compare' }).click();
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.locator('.map-marker text', { hasText: 'North Ford' })).toBeVisible();
});

test('markers can create and link a wiki entity', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByLabel('New map').fill('Salt Road');
  await page.getByRole('button', { name: 'Create map' }).click();
  await page.getByRole('img', { name: 'Map Salt Road' }).click({ position: { x: 300, y: 240 } });
  await page.locator('.map-marker text').click();
  await page.getByLabel('Label').fill('Old Watch');
  await page.getByLabel('New entity type').selectOption({ label: 'Location' });
  await page.getByRole('button', { name: 'Create entity from marker' }).click();
  await expect(page.getByRole('button', { name: 'Unlink entity' })).toBeVisible();

  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Location' }).click();
  await expect(page.getByText('Old Watch', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.locator('.map-marker text').click();
  await page.getByRole('button', { name: 'Unlink entity' }).click();
  await expect(page.getByRole('button', { name: 'Create entity from marker' })).toBeVisible();
});

test('terrain tools draw a polygon and include it in exports', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByLabel('New map').fill('Salt Road');
  await page.getByRole('button', { name: 'Create map' }).click();
  await page.getByLabel('Scale').fill('5');
  await page.getByLabel('Scale').press('Tab');
  await page.getByLabel('Unit').fill('km');
  await page.getByLabel('Unit').press('Tab');
  await expect(page.locator('.map-scale-bar text')).toHaveText('5 km');
  await page.getByLabel('Grid type').selectOption('hex');
  await page.getByLabel('Terrain preset').selectOption('forest');
  await page.getByText('Export options').click();
  await page.getByLabel('Export width').fill('600');
  await page.getByLabel('Transparent PNG/SVG').check();
  await page.getByLabel('Include legend').check();
  await page.getByLabel('Tool').selectOption('terrain');
  const map = page.getByRole('img', { name: 'Map Salt Road' });
  await map.click({ position: { x: 200, y: 180 } });
  await map.click({ position: { x: 420, y: 220 } });
  await map.click({ position: { x: 320, y: 400 } });
  await page.getByRole('button', { name: 'Finish feature' }).click();
  await expect(page.locator('.map-feature polygon')).toHaveCount(1);
  await expect(page.locator('.map-feature polygon')).toHaveAttribute(
    'fill',
    /url\(#map-texture-/,
  );
  await page.locator('.map-feature polygon').click();
  await expect(page.getByLabel('Texture')).toHaveValue('grass');
  await page.getByLabel('Texture').selectOption('dots');
  await page.getByLabel('Pressure').focus();
  await page.keyboard.press('End');
  await expect(page.getByLabel('Pressure')).toHaveValue('100');
  await page.getByRole('button', { name: 'Save feature' }).click();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export SVG' }).click();
  const download = await downloadPromise;
  const path = await download.path();
  const exported = await readFile(path!, 'utf8');
  expect(exported).toContain('<polygon');
  expect(exported).toContain('Terrain');
  expect(exported).toContain('5 km');
  expect(exported).toContain('width="600"');
  expect(exported).toContain('map-export-legend');
  expect(exported).toContain('export-grid');
  expect(exported).toContain('#4f7a52');
  expect(exported).toContain('export-texture-');
  expect(exported).toContain('stroke-width="4.5"');
  expect(exported).not.toMatch(/<svg[^>]*>\n<rect /);
});

test('touch drawing captures stylus pressure', async ({ page, context }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByLabel('New map').fill('Touch Map');
  await page.getByRole('button', { name: 'Create map' }).click();
  await page.getByLabel('Tool').selectOption('river');
  const map = page.getByRole('img', { name: 'Map Touch Map' });
  const box = (await map.boundingBox())!;
  const client = await context.newCDPSession(page);
  const points: Array<[number, number, number]> = [
    [120, 120, 0.9],
    [220, 170, 0.9],
    [320, 220, 0.9],
  ];
  for (const [offsetX, offsetY, force] of points) {
    const x = box.x + offsetX;
    const y = box.y + offsetY;
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y, force, id: 1 }],
    });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await page.getByRole('button', { name: 'Finish feature' }).click();
  await page.locator('.map-feature').dispatchEvent('click');
  await expect(page.getByLabel('Pressure')).toHaveValue('90');
});

test('continuity warns about manuscript places missing from maps', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Wiki', exact: true }).click();
  await page.locator('.wiki-type-button', { hasText: 'Location' }).click();
  await page.getByRole('button', { name: 'New Location' }).click();
  await page.getByLabel('Entry name').fill('North Ford');
  await page.getByRole('button', { name: 'Create entry' }).click();

  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await page.getByLabel('Manuscript text').fill('The road reaches North Ford.');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');

  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await page.getByLabel('New map').fill('Salt Road');
  await page.getByRole('button', { name: 'Create map' }).click();
  await page.getByRole('button', { name: 'Check continuity' }).click();
  await expect(
    page.getByRole('region', { name: 'Map continuity' }).getByText(/North Ford.*no map marker/),
  ).toBeVisible();
});
