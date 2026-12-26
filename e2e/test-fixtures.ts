import { test as base } from '@playwright/test';
import { addCoverageReport } from 'monocart-reporter';

export const test = base.extend<{ autoCoverage: void }>({
  autoCoverage: [
    async ({ page }, use) => {
      await page.coverage.startJSCoverage({ resetOnNavigation: false });
      await page.coverage.startCSSCoverage({ resetOnNavigation: false });
      await use();
      const coverage = [
        ...(await page.coverage.stopJSCoverage()),
        ...(await page.coverage.stopCSSCoverage()),
      ];
      await addCoverageReport(coverage, test.info());
    },
    { auto: true },
  ],
});

export { expect, type Page } from '@playwright/test';
