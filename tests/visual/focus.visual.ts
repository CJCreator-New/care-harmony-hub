import { expect, test } from '@playwright/test';
import { openAs } from './support/backend';
import { tabThrough } from './support/measure';
import { PAGES } from './support/screens';
import { settle } from './support/settle';

const MODES = [
  { name: 'light', theme: 'light', size: { width: 1280, height: 800 } },
  { name: 'dark', theme: 'dark', size: { width: 1280, height: 800 } },
  { name: 'dark, 200% zoom', theme: 'dark', size: { width: 640, height: 400 } },
  { name: 'light, 400% zoom', theme: 'light', size: { width: 320, height: 256 } },
  { name: 'forced colours', theme: 'light', size: { width: 1280, height: 800 }, forced: true },
] as const;

for (const mode of MODES) {
  test.describe(mode.name, () => {
    for (const [name, role, path] of PAGES) {
      test(`${name} shows where focus is`, async ({ page }) => {
        await page.setViewportSize(mode.size);
        if ('forced' in mode)
          await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
        await openAs(page, role, path, { theme: mode.theme });
        await settle(page);
        const stops = await tabThrough(page);
        expect(stops.length, 'nothing on the page takes focus').toBeGreaterThan(2);
        expect
          .soft(
            stops.filter((stop) => !stop.visible).map((stop) => stop.name),
            'no focus ring'
          )
          .toEqual([]);
        expect
          .soft(
            stops.filter((stop) => stop.covered).map((stop) => stop.name),
            'focus hidden behind something'
          )
          .toEqual([]);
        if (!('forced' in mode))
          expect
            .soft(
              stops
                .filter((stop) => stop.contrast > 0 && stop.contrast < 3)
                .map((stop) => `${stop.name} ${stop.contrast.toFixed(1)}`),
              'ring under 3:1'
            )
            .toEqual([]);
      });
    }
  });
}
