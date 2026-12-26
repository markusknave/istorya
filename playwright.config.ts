import { defineConfig } from '@playwright/test';
import type { CoverageResults, V8CoverageEntry } from 'monocart-reporter';

const COVERAGE_THRESHOLDS: Record<
  'statements' | 'branches' | 'functions' | 'lines',
  number
> = {
  statements: 60,
  branches: 50,
  functions: 52,
  lines: 60,
};

const CRITICAL_FILE_LINE_THRESHOLDS: Record<string, number> = {
  'readerExport.ts': 75,
  'localLanguage.ts': 80,
  'textPdf.ts': 90,
};

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: false,
  retries: 0,
  timeout: 45_000,
  reporter: [
    ['list'],
    [
      'monocart-reporter',
      {
        name: 'Istorya Playwright',
        outputFile: './coverage/playwright-report/index.html',
        coverage: {
          name: 'Istorya frontend',
          outputDir: './coverage/frontend',
          reports: ['html', 'lcovonly', 'text-summary'],
          entryFilter: (entry: V8CoverageEntry) =>
            entry.url.startsWith('http://127.0.0.1:4173/src/'),
          sourceFilter: (sourcePath: string) =>
            !sourcePath.includes('/') &&
            !sourcePath.includes('\\') &&
            /\.(tsx?)$/.test(sourcePath),
          onEnd: (results?: CoverageResults) => {
            if (!results) {
              throw new Error('Frontend coverage data was not collected.');
            }
            const failures = Object.entries(COVERAGE_THRESHOLDS).flatMap(
              ([metric, minimum]) => {
                const value =
                  results.summary[
                    metric as keyof typeof COVERAGE_THRESHOLDS
                  ].pct;
                const numeric = typeof value === 'number' ? value : 0;
                return numeric < minimum
                  ? [`${metric} ${numeric.toFixed(2)}% < ${minimum}%`]
                  : [];
              },
            );
            for (const [file, minimum] of Object.entries(
              CRITICAL_FILE_LINE_THRESHOLDS,
            )) {
              const match = results.files.find(
                (entry) =>
                  entry.sourcePath.endsWith(`/${file}`) ||
                  entry.sourcePath === file,
              );
              if (!match) continue;
              const value = match.summary.lines.pct;
              const numeric = typeof value === 'number' ? value : 0;
              if (numeric < minimum) {
                failures.push(`${file} lines ${numeric.toFixed(2)}% < ${minimum}%`);
              }
            }
            if (failures.length > 0) {
              throw new Error(
                `Frontend coverage below threshold: ${failures.join(', ')}`,
              );
            }
          },
        },
      },
    ],
  ],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: 'pnpm exec vite --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
