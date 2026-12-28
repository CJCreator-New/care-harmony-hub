import { expect, test } from '@playwright/test';
import { openAs, type Scenario } from './support/backend';
import { NO_READS, PAGES } from './support/screens';
import { settle } from './support/settle';

/** Every signed-in page in every state: it says something, and a failure is never dressed up as "nothing here". */
const SCENARIOS: Scenario[] = ['data', 'empty', 'error', 'loading'];

const FAILURE = /could not (be )?load|couldn.t load|unavailable|—/i;

for (const [name, role, path] of PAGES.filter(([, role]) => role)) {
  for (const scenario of SCENARIOS) {
    test(`${name}, ${scenario}`, async ({ page }) => {
      const crashes: string[] = [];
      page.on('pageerror', (error) => crashes.push(error.message));
      await openAs(page, role, path, { scenario });
      if (scenario === 'loading') await page.waitForTimeout(2_500);
      else await settle(page);
      const main = page.locator('main').first();
      await expect(main).toBeVisible();
      const text = (await main.innerText()).trim();
      const skeletons = main.locator('[data-slot="skeleton"]');
      // A field whose options are loading has no skeleton. It says so with aria-busy.
      const placeholders =
        (await skeletons.count()) + (await main.locator('[aria-busy="true"]').count());
      // Grey blocks count as content only when they cover a real part of the page.
      const covered = await skeletons.evaluateAll((blocks) =>
        blocks.reduce((sum, block) => {
          const { width, height } = block.getBoundingClientRect();
          return sum + width * height;
        }, 0)
      );
      expect.soft(text.length > 20 || covered > 40_000, 'the page is blank').toBe(true);
      expect
        .soft(text, 'raw values reached the screen')
        .not.toMatch(/\b(undefined|NaN|null|Invalid Date|\[object Object\])\b/);
      expect.soft(crashes, 'uncaught errors').toEqual([]);

      const errors = await main
        .getByRole('alert')
        .filter({ hasText: /could not load/i })
        .count();
      if (scenario === 'loading') {
        if (!NO_READS.has(name))
          expect.soft(placeholders, 'no skeleton while loading').toBeGreaterThan(0);
        expect.soft(errors, 'reports a failure while still loading').toBe(0);
      } else {
        expect.soft(placeholders, 'a skeleton never resolved').toBe(0);
      }
      if (scenario === 'data' || scenario === 'empty')
        expect.soft(errors, 'reports a failure although every read worked').toBe(0);
      if (scenario === 'error' && !NO_READS.has(name))
        expect.soft(text, 'every read failed and the page does not say so').toMatch(FAILURE);
    });
  }
}
