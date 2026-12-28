import { expect, test } from '@playwright/test';
import { openAs, type Scenario } from './support/backend';
import { PAGES } from './support/screens';
import { settle } from './support/settle';

/** Every signed-in page in every state: it says something, and a failure is never dressed up as "nothing here". */
const SCENARIOS: Scenario[] = ['data', 'empty', 'error', 'loading'];

for (const [name, role, path] of PAGES.filter(([, role]) => role)) {
  for (const scenario of SCENARIOS) {
    test(`${name}, ${scenario}`, async ({ page }) => {
      const crashes: string[] = [];
      page.on('pageerror', (error) => crashes.push(error.message));
      await openAs(page, role, path, { scenario });
      if (scenario === 'loading') await page.waitForTimeout(2_500);
      else await settle(page);
      const main = page.locator('main, [role="status"]').first();
      await expect(main).toBeVisible();
      const text = (await main.innerText()).trim();
      const placeholders = await page.locator('[data-slot="skeleton"]').count();
      expect.soft(text.length + placeholders, 'the page is blank').toBeGreaterThan(20);
      expect
        .soft(text, 'raw values reached the screen')
        .not.toMatch(/\b(undefined|NaN|null|Invalid Date|\[object Object\])\b/);
      expect.soft(crashes, 'uncaught errors').toEqual([]);
      if (scenario === 'loading')
        expect.soft(placeholders, 'no skeleton while loading').toBeGreaterThan(0);
      if (scenario !== 'loading') expect.soft(placeholders, 'a skeleton never resolved').toBe(0);
    });
  }
}
