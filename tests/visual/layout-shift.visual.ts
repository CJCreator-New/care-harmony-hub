import { expect, test, type Page } from '@playwright/test';
import { openAs } from './support/backend';
import { layoutShiftScore, recordLayoutShifts } from './support/measure';
import { PAGES } from './support/screens';
import { settle } from './support/settle';

/** Google's "good" limit is 0.1 over a whole visit. Loading alone should stay well under it. */
const LIMIT = 0.05;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

/** A list that turns out empty or failed is shorter than its skeleton, so a little movement is allowed. */
const SHORTER_LIMIT = 0.1;

async function expectStill(page: Page, label: string, limit = LIMIT) {
  await settle(page);
  await page.waitForTimeout(500);
  const { score, worst } = await layoutShiftScore(page);
  expect.soft(score, `${label}, largest shift: ${JSON.stringify(worst)}`).toBeLessThan(limit);
}

for (const [device, size] of Object.entries({ desktop: DESKTOP, phone: PHONE })) {
  for (const [name, role, path] of PAGES) {
    test(`${name} holds still while loading, ${device}`, async ({ page }) => {
      await page.setViewportSize(size);
      await recordLayoutShifts(page);
      await openAs(page, role, path);
      await expectStill(page, device);
    });
  }
}

for (const scenario of ['empty', 'error'] as const) {
  for (const [name, role, path] of PAGES.filter(([, role]) => role)) {
    test(`${name} holds still when the result is ${scenario}, phone`, async ({ page }) => {
      await page.setViewportSize(PHONE);
      await recordLayoutShifts(page);
      await openAs(page, role, path, { scenario });
      await expectStill(page, scenario, SHORTER_LIMIT);
    });
  }
}

/** Answers never come back together. The first one must not move what still waits for the others. */
const SLOW_TABLES = ['lab_orders', 'medications', 'staff_invitations', 'patient_queue'];
for (const [name, role, path] of PAGES.filter(([name]) => name.startsWith('dashboard-'))) {
  for (const slow of SLOW_TABLES) {
    test(`${name} holds still when ${slow} fails last, phone`, async ({ page }) => {
      await page.setViewportSize(PHONE);
      await recordLayoutShifts(page);
      await openAs(page, role, path, {
        scenario: 'error',
        latencyMs: (table) => (table === slow ? 700 : 0),
      });
      await expectStill(page, `${slow} last`, SHORTER_LIMIT);
    });
  }
}

/** Lighthouse's mobile profile: slow 4G, a CPU four times slower, and a backend that takes its time. */
async function throttle(page: Page) {
  const client = await page.context().newCDPSession(page);
  await client.send('Network.enable');
  await client.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}

const KEY_PAGES = PAGES.filter(([name]) =>
  [
    'login',
    'dashboard-doctor',
    'dashboard-nurse',
    'portal',
    'queue',
    'laboratory',
    'pharmacy',
    'billing',
  ].includes(name)
);

for (const [name, role, path] of KEY_PAGES) {
  for (const [label, size] of Object.entries({
    phone: PHONE,
    '200% zoom': { width: 640, height: 400 },
  })) {
    test(`${name} holds still on a slow connection, ${label}`, async ({ page }) => {
      test.slow(); // three times the timeout: the page itself is throttled
      await page.setViewportSize(size);
      await recordLayoutShifts(page);
      await throttle(page);
      await openAs(page, role, path, { latencyMs: 400 });
      await page.locator('main, h1').first().waitFor();
      await expectStill(page, 'first visit');
      await page.reload();
      await page.locator('main, h1').first().waitFor();
      await expectStill(page, 'repeat visit, assets cached');
    });
  }
}
