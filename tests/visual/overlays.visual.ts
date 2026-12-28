import { expect, test, type Page } from '@playwright/test';
import { openAs } from './support/backend';
import { tabThrough } from './support/measure';
import { settle } from './support/settle';

const PHONE = { width: 390, height: 844 };

interface Overlay {
  name: string;
  path: string;
  phone?: boolean;
  /** Opens it from the keyboard and returns the control that must get focus back. */
  trigger: (page: Page) => ReturnType<Page['getByRole']>;
  panel: (page: Page) => ReturnType<Page['getByRole']>;
}

const OVERLAYS: Overlay[] = [
  {
    name: 'dialog',
    path: '/design-system',
    trigger: (page) => page.getByRole('button', { name: 'Open dialog' }),
    panel: (page) => page.getByRole('dialog'),
  },
  {
    name: 'combobox',
    path: '/design-system',
    trigger: (page) => page.locator('[data-gallery="forms"] button', { hasText: 'Fatima Begum' }),
    panel: (page) => page.getByRole('listbox'),
  },
  {
    name: 'command palette',
    path: '/dashboard',
    trigger: (page) => page.getByRole('button', { name: /^Search patients/ }),
    panel: (page) => page.getByRole('dialog'),
  },
  {
    name: 'account menu',
    path: '/dashboard',
    trigger: (page) => page.getByRole('button', { name: /^Account menu/ }),
    panel: (page) => page.getByRole('menu'),
  },
  {
    name: 'notifications',
    path: '/dashboard',
    trigger: (page) => page.locator('header').getByRole('button', { name: /notification/i }),
    panel: (page) => page.getByRole('dialog'),
  },
  {
    name: 'navigation drawer',
    path: '/dashboard',
    phone: true,
    trigger: (page) => page.getByRole('button', { name: 'Open navigation menu' }),
    panel: (page) => page.locator('#app-sidebar') as unknown as ReturnType<Page['getByRole']>,
  },
];

for (const theme of ['light', 'dark'] as const) {
  for (const overlay of OVERLAYS) {
    test(`${overlay.name} holds focus and gives it back, ${theme}`, async ({ page }) => {
      if (overlay.phone) await page.setViewportSize(PHONE);
      await openAs(page, overlay.path === '/dashboard' ? 'nurse' : null, overlay.path, { theme });
      await settle(page);
      const trigger = overlay.trigger(page);
      await trigger.focus();
      await page.keyboard.press('Enter');
      const panel = overlay.panel(page);
      await expect(panel).toBeInViewport();

      const inside = () =>
        page.evaluate(
          () =>
            !!document.activeElement?.closest(
              '[role="dialog"], [role="menu"], [data-radix-popper-content-wrapper], #app-sidebar'
            )
        );
      expect(await inside(), 'focus moves into the overlay').toBe(true);

      const stops = await tabThrough(page, 12);
      expect.soft(await inside(), 'Tab leaves the overlay').toBe(true);
      expect
        .soft(stops.filter((stop) => !stop.visible || stop.covered).map((stop) => stop.name))
        .toEqual([]);

      await page.keyboard.press('Escape');
      await expect(panel).not.toBeInViewport();
      await expect(trigger).toBeFocused();
    });
  }
}
