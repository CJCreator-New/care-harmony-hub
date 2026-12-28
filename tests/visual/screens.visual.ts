import { expect, test } from '@playwright/test';
import { openAs, type Role, type Scenario } from './support/backend';
import { settle } from './support/settle';

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

test.describe('component states', () => {
  for (const theme of ['light', 'dark'] as const) {
    for (const [name, size] of Object.entries({ desktop: DESKTOP, phone: PHONE })) {
      test(`${theme}, ${name}`, async ({ page }) => {
        await page.setViewportSize(size);
        await openAs(page, null, '/design-system', { theme });
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const sections = page.locator('[data-gallery]');
        // One picture per section: a diff then names the component group that changed.
        for (const section of await sections.all()) {
          const id = await section.getAttribute('data-gallery');
          await expect.soft(section).toHaveScreenshot(`gallery-${id}-${theme}-${name}.png`);
        }
      });
    }
  }
});

const SCREENS: [name: string, role: Role | null, path: string, scenario?: Scenario][] = [
  ['landing', null, '/hospital'],
  ['login', null, '/hospital/login'],
  ['dashboard-doctor', 'doctor', '/dashboard'],
  ['dashboard-nurse', 'nurse', '/dashboard'],
  ['dashboard-receptionist', 'receptionist', '/dashboard'],
  ['dashboard-pharmacist', 'pharmacist', '/dashboard'],
  ['dashboard-lab', 'lab_technician', '/dashboard'],
  ['dashboard-admin', 'admin', '/dashboard'],
  ['dashboard-patient', 'patient', '/dashboard'],
  ['portal-patient', 'patient', '/patient/portal'],
  ['queue', 'nurse', '/queue'],
  ['queue-empty', 'nurse', '/queue', 'empty'],
  ['queue-error', 'nurse', '/queue', 'error'],
];

test.describe('key screens', () => {
  for (const [name, role, path, scenario] of SCREENS) {
    for (const [device, size, theme] of [
      ['desktop', DESKTOP, 'light'],
      ['phone', PHONE, 'dark'],
    ] as const) {
      test(`${name}, ${device}`, async ({ page }) => {
        await page.setViewportSize(size);
        await openAs(page, role, path, { scenario, theme });
        await settle(page);
        await expect(page).toHaveScreenshot(`${name}-${device}.png`);
      });
    }
  }
});
