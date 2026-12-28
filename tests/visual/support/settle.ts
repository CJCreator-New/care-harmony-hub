import type { Page } from '@playwright/test';
import { refusedRequests, requestedPath } from './backend';

/** Data has arrived, fonts are in, and the page's own skeletons are gone. */
export async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page
    .waitForFunction(
      () =>
        !document.querySelector(
          '[data-slot="skeleton"], [aria-label="Loading page"], [aria-busy="true"]'
        ),
      null,
      {
        timeout: 8_000,
      }
    )
    .catch(() => undefined); // the loading scenario keeps its skeletons

  // A guard or a feature flag can redirect. Without this, a suite would pass on the wrong page.
  const wanted = requestedPath.get(page);
  const actual = new URL(page.url()).pathname;
  if (wanted && wanted !== actual) throw new Error(`Opened ${wanted} but landed on ${actual}`);

  // Fixtures answer anything, so a query that the live database refuses would look healthy here.
  const refused = refusedRequests.get(page);
  if (refused?.size) throw new Error(`The database would refuse: ${[...refused].join('; ')}`);
}
