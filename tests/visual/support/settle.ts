import type { Page } from '@playwright/test';

/** Data has arrived, fonts are in, and the page's own skeletons are gone. */
export async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page
    .waitForFunction(
      () => !document.querySelector('[data-slot="skeleton"], [aria-label="Loading page"]'),
      null,
      {
        timeout: 8_000,
      }
    )
    .catch(() => undefined); // the loading scenario keeps its skeletons
}
