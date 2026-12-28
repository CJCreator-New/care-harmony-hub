import { expect, test, type Page } from '@playwright/test';
import { openAs } from './support/backend';
import { clippedText, horizontalOverflow } from './support/measure';
import { PAGES } from './support/screens';
import { settle } from './support/settle';

const DESKTOP = { width: 1280, height: 1024 };

/** Applies a condition and returns how to undo it. */
type Prepare = (page: Page) => Promise<() => Promise<unknown>>;

/** WCAG 1.4.10 and 1.4.4: browser zoom shrinks the viewport, so 400% of 1280px is 320px. */
const CASES: [name: string, size: { width: number; height: number }, prepare?: Prepare][] = [
  ['200% zoom', { width: 640, height: 512 }],
  ['400% zoom', { width: 320, height: 256 }],
  ['browser font size 200%', DESKTOP, enlargeBrowserFont],
  ['text-only zoom 200%', DESKTOP, enlargeText],
  ['text 40% longer', { width: 390, height: 844 }, lengthenText], // last: it cannot be undone
];

/** The browser's own font-size setting. It moves rem breakpoints too. */
async function enlargeBrowserFont(page: Page) {
  const client = await page.context().newCDPSession(page);
  const set = (standard: number) =>
    client.send('Page.setFontSizes', { fontSizes: { standard, fixed: standard - 3 } });
  await set(32);
  return () => set(16);
}

/** Harsher: the text doubles and the breakpoints stay where they were. */
async function enlargeText(page: Page) {
  const style = await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  return () => style.evaluate((element) => (element as Element).remove());
}

/** Pseudo-localisation: German and Tamil run about 40% longer than English. */
async function lengthenText(page: Page) {
  await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      const text = node.textContent?.trim() ?? '';
      if (!text || !/[a-z]{3}/i.test(text) || node.parentElement?.closest('script, style'))
        continue;
      const extra = 'äëïöü ñßé '
        .repeat(Math.ceil(text.length / 25))
        .slice(0, Math.ceil(text.length * 0.4));
      node.textContent = `${node.textContent} ${extra}`;
    }
  });
  return async () => undefined;
}

for (const [name, role, path] of PAGES) {
  test(`${name} reflows`, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await openAs(page, role, path);
    await settle(page);
    for (const [label, size, prepare] of CASES) {
      await page.setViewportSize(size);
      const undo = await prepare?.(page);
      await page.waitForTimeout(150);
      const { excess, offenders } = await horizontalOverflow(page);
      expect
        .soft(excess, `${label}: sideways scroll from ${offenders.join(', ')}`)
        .toBeLessThanOrEqual(1);
      expect.soft(await clippedText(page), `${label}: cut-off text`).toEqual([]);
      const banner = page.getByRole('alert', { name: 'Critical results without a read-back' });
      if (await banner.isVisible()) {
        const value = await banner
          .getByText(/^Critical: /)
          .first()
          .boundingBox({ timeout: 2000 });
        expect
          .soft(value?.width, `${label}: the critical value is squeezed out`)
          .toBeGreaterThan(90);
      }
      await undo?.();
    }
  });
}
