import { expect, test, type Page } from '@playwright/test';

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
