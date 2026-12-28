import { defineConfig } from '@playwright/test';

/**
 * Screenshots and layout checks against a stubbed backend and a pinned clock (tests/visual).
 * Baselines change only through `npm run test:visual:update`, reviewed as an image diff.
 */
const baseURL = process.env.VISUAL_BASE_URL ?? 'http://127.0.0.1:4173';

// A bundled build, so nothing recompiles mid-test. NODE_ENV=development keeps the mock sign-in and
// the state gallery, which production builds leave out.
const outDir = 'node_modules/.cache/visual-build';
const build = `NODE_ENV=development npx vite build --mode test --logLevel warn --outDir ${outDir}`;
const serve = `npx vite preview --mode test --outDir ${outDir} --host 127.0.0.1 --port 4173 --strictPort`;

export default defineConfig({
  testDir: 'tests/visual',
  testMatch: '**/*.visual.ts',
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 2 : 3,
  timeout: 45_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  expect: {
    toHaveScreenshot: {
      // Measured on the gallery: GPU off, full hinting and LCD text change 0 pixels at this
      // threshold; losing one 8px priority glyph changes 65, and a slightly wrong primary 24,000.
      // Playwright's default threshold (0.2) lets the wrong primary through.
      threshold: 0.03,
      maxDiffPixels: 20,
      animations: 'disabled',
      caret: 'hide',
    },
  },
  use: {
    baseURL,
    serviceWorkers: 'block', // the PWA worker would answer requests before the stub does
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    contextOptions: { reducedMotion: 'reduce' },
    launchOptions: {
      executablePath: process.env.VISUAL_CHROMIUM_PATH,
      args: [
        '--font-render-hinting=none',
        '--disable-lcd-text',
        '--disable-component-update',
        ...(process.env.VISUAL_CHROMIUM_ARGS?.split(' ') ?? []),
      ],
    },
  },
  webServer: {
    command: `${build} && ${serve}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
