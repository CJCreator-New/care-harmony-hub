import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { openAs } from './support/backend';
import { PAGES } from './support/screens';
import { settle } from './support/settle';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const theme of ['light', 'dark'] as const) {
  for (const [name, role, path] of PAGES) {
    test(`${name} passes axe, ${theme}`, async ({ page }) => {
      await openAs(page, role, path, { theme });
      await settle(page);
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
      expect(
        violations.map(({ id, nodes }) => `${id} ×${nodes.length}: ${nodes[0].target.join(' ')}`)
      ).toEqual([]);
    });
  }
}

/** One place, one name: the heading, the last breadcrumb and the browser tab agree. */
for (const [name, role, path] of PAGES.filter(([, role]) => role)) {
  test(`${name} has one name`, async ({ page }) => {
    await openAs(page, role, path);
    await settle(page);
    const crumb = page.getByRole('navigation', { name: 'Breadcrumb' });
    const last = (await crumb.locator('[aria-current="page"]').last().innerText()).trim();
    // The first screen greets the role ("Nursing"); it is called Dashboard in the menu.
    if (last !== 'Dashboard') await expect(page.locator('h1')).toHaveText(last);
    // A page about one patient has their name as heading, and keeps it out of the browser tab.
    if (/\/[\da-f-]{36}$/.test(path)) {
      await expect(page).toHaveTitle(/^(Patient record|Consultation) \|/);
      return;
    }
    await expect(page).toHaveTitle(
      new RegExp(`^${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
    );
  });
}

/** Front-loading: in a list of controls, the words that tell two rows apart must be in the name. */
for (const [name, role, path] of PAGES) {
  test(`${name} names every control, and no two rows alike`, async ({ page }) => {
    await openAs(page, role, path);
    await settle(page);
    const { unnamed, repeated, cut } = await page.evaluate(() => {
      const visible = (element: Element) =>
        element.getClientRects().length > 0 && !element.closest('[aria-hidden="true"]');
      const nameOf = (element: Element) => {
        const label = (element as HTMLButtonElement).labels?.[0]?.textContent?.trim();
        if (label) return label;
        const by = element.getAttribute('aria-labelledby');
        const text = by
          ? by
              .split(' ')
              .map((id) => document.getElementById(id)?.textContent ?? '')
              .join(' ')
          : (element.getAttribute('aria-label') ?? element.textContent ?? '');
        return text.replace(/\s+/g, ' ').trim() || (element.getAttribute('title') ?? '');
      };
      const controls = [...document.querySelectorAll('main button, main a[href]')].filter(visible);
      const rows = [...document.querySelectorAll('main tr, main li, main article')].filter(visible);
      // "View", "View", "View" in a list: a screen reader's list of buttons cannot tell them apart.
      const perName = new Map<string, number>();
      for (const row of rows)
        for (const control of row.querySelectorAll('button, a[href]'))
          if (control.closest('tr, li, article') === row && visible(control))
            perName.set(nameOf(control), (perName.get(nameOf(control)) ?? 0) + 1);
      return {
        unnamed: controls
          .filter((control) => !nameOf(control))
          .map((control) => control.outerHTML.slice(0, 90)),
        repeated: [...perName]
          .filter(([, count]) => count > 1)
          .map(([label, count]) => `${label} ×${count}`),
        // An ellipsis may hide the tail, never everything: two words or 12 characters must survive.
        cut: [...document.querySelectorAll('main .truncate, main [class*="line-clamp"]')]
          .filter((element) => visible(element) && element.scrollWidth > element.clientWidth + 1)
          .filter(
            (element) => element.clientWidth / parseFloat(getComputedStyle(element).fontSize) < 6
          )
          .map((element) => (element.textContent ?? '').trim().slice(0, 60)),
      };
    });
    expect.soft(unnamed, 'controls without a name').toEqual([]);
    expect.soft(repeated, 'same name in several rows').toEqual([]);
    expect.soft(cut, 'cut too short to recognise').toEqual([]);
  });
}
