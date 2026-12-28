import { expect, test, type Page } from './test-fixtures';

async function onboard(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Keep the whole story/i })).toBeVisible();
  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Projects folder').fill('/tmp/istorya-accessibility-e2e');
  await page.getByRole('radio', { name: /Keep AI off/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Project title').fill('The Salt Road');
  await page.getByLabel('Author name (optional)').fill('A. Writer');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
}

interface ContrastPair {
  label: string;
  foreground: string;
  background: string;
}

function parseHex(value: string): [number, number, number] {
  const hex = value.trim().replace('#', '');
  const normalized =
    hex.length === 3
      ? hex
          .split('')
          .map((character) => `${character}${character}`)
          .join('')
      : hex;
  return [
    Number.parseInt(normalized.slice(0, 2), 16) / 255,
    Number.parseInt(normalized.slice(2, 4), 16) / 255,
    Number.parseInt(normalized.slice(4, 6), 16) / 255,
  ];
}

function luminance([red, green, blue]: [number, number, number]): number {
  const channel = (value: number): number =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

function contrast(foreground: string, background: string): number {
  const first = luminance(parseHex(foreground));
  const second = luminance(parseHex(background));
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

test('workspace remains usable at 150 percent text scaling', async ({ page }) => {
  await onboard(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '150%';
  });
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await expect(page.getByLabel('Manuscript text')).toBeVisible();
  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(horizontalOverflow).toBeLessThanOrEqual(1);
});

async function tabTo(page: Page, label: string) {
  for (let index = 0; index < 140; index += 1) {
    await page.keyboard.press('Tab');
    const matched = await page.evaluate((needle) => {
      const element = document.activeElement;
      if (
        !element ||
        element === document.body ||
        element === document.documentElement
      ) {
        return false;
      }
      const labeled =
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement;
      const labels = labeled
        ? Array.from(element.labels ?? []).map((label) => label.textContent ?? '')
        : [];
      const text = [
        element.getAttribute('aria-label') ?? '',
        element.getAttribute('placeholder') ?? '',
        element.textContent ?? '',
        ...labels,
      ]
        .join(' ')
        .replace(/\s+/g, ' ');
      return text.includes(needle);
    }, label);
    if (matched) return;
  }
  throw new Error(`Could not reach ${label} with Tab`);
}

test('onboarding, editing, save, and settings work with keyboard only', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Keep the whole story/i })).toBeVisible();
  await tabTo(page, 'Match system');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await tabTo(page, 'Continue');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /Where your projects live/i })).toBeVisible();
  await tabTo(page, 'Projects folder');
  await page.keyboard.press('Control+A');
  await page.keyboard.type('/tmp/istorya-keyboard-e2e');
  await tabTo(page, 'Continue');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: /Start a project/i })).toBeVisible();
  await tabTo(page, 'Project title');
  await page.keyboard.type('The Keyboard Road');
  await tabTo(page, 'Author name');
  await page.keyboard.type('K. Writer');
  await tabTo(page, 'Create project');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await tabTo(page, 'Open settings');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Settings', { exact: true })).toBeVisible();
  await tabTo(page, 'Back');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Chapter One' })).toBeVisible();
  await tabTo(page, 'Manuscript text');
  await page.keyboard.type('A keyboard-authored line.');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
});

async function expectNamedControls(page: Page, screen: string) {
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  await session.detach();
  const interactive: Record<string, true> = {
    button: true,
    checkbox: true,
    combobox: true,
    link: true,
    radio: true,
    searchbox: true,
    slider: true,
    switch: true,
    tab: true,
    textbox: true,
  };
  const unnamed = nodes
    .filter(
      (node) =>
        !node.ignored &&
        Boolean(interactive[String(node.role?.value ?? '')]) &&
        !String(node.name?.value ?? '').trim(),
    )
    .map((node) => `${String(node.role?.value)}#${String(node.nodeId)}`);
  expect(unnamed, `${screen} has interactive controls without accessible names`).toEqual([]);
}

test('version restore works with keyboard only', async ({ page }) => {
  await onboard(page);
  const editor = page.getByLabel('Manuscript text');
  await editor.fill('First version.');
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-state')).toHaveText('Saved');
  await editor.fill('Second version.');
  await tabTo(page, 'Version history');
  await page.keyboard.press('Enter');
  await tabTo(page, 'View version from');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Version preview' })).toContainText(
    'First version.',
  );
  await tabTo(page, 'Restore this version');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Manuscript text')).toHaveValue('First version.');
});

test('recovery banner restores a draft with keyboard only', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Open settings' }).click();
  await page.getByLabel('Autosave after inactivity (seconds)').fill('30');
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByLabel('Manuscript text').fill('A keyboard recovery draft.');
  await page.waitForTimeout(2200);
  await page.reload();
  await expect(page.getByText('Unsaved draft recovered')).toBeVisible();
  await tabTo(page, 'Restore draft');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Manuscript text')).toHaveValue(
    'A keyboard recovery draft.',
  );
});

test('main screens expose accessible names for interactive controls', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Keep the whole story/i })).toBeVisible();
  await expectNamedControls(page, 'onboarding');
  await onboard(page);
  await expectNamedControls(page, 'workspace');
  await page.getByRole('button', { name: 'Open settings' }).click();
  await expect(page.getByText('Settings', { exact: true })).toBeVisible();
  await expectNamedControls(page, 'settings');
});

test('light and dark theme tokens meet text contrast requirements', async ({ page }) => {
  await page.goto('/');
  const themes = await page.evaluate(() => {
    const inspect = (theme: 'light' | 'dark') => {
      document.documentElement.dataset.theme = theme;
      const style = getComputedStyle(document.documentElement);
      const read = (name: string): string => style.getPropertyValue(name).trim();
      return {
        theme,
        pairs: [
          ['body', '--fg', '--surface'],
          ['muted', '--muted', '--surface'],
          ['panel text', '--fg', '--surface-2'],
          ['accent button', '--accent-fg', '--accent'],
          ['success', '--success', '--surface'],
          ['warning', '--warning', '--surface'],
          ['error', '--error', '--surface'],
        ].map(([label, foreground, background]) => ({
          label,
          foreground: read(foreground!),
          background: read(background!),
        })),
      };
    };
    return [inspect('light'), inspect('dark')];
  });
  for (const theme of themes) {
    for (const pair of theme.pairs as ContrastPair[]) {
      const ratio = contrast(pair.foreground, pair.background);
      expect(
        ratio,
        `${theme.theme} ${pair.label}: ${pair.foreground} on ${pair.background}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  }
});
