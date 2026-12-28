import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (tests/e2e) against the production build, with an in-memory hospital in place of
 * Supabase. No password, no network and no other server is needed. See tests/e2e/README.md.
 */
const port = 4180;
const baseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${port}`;
const outDir = 'node_modules/.cache/e2e-build';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    serviceWorkers: 'block', // the PWA worker would answer requests before the hospital does
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.E2E_CHROMIUM_PATH },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, grepInvert: /@phone-only/ },
    // The same journeys with the nurse, the doctor and the patient on a phone.
    { name: 'phone', use: { ...devices['Pixel 7'] }, grep: /@phone/ },
  ],
  webServer: {
    command: `npx vite build --logLevel warn --outDir ${outDir} && npx vite preview --outDir ${outDir} --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      VITE_SUPABASE_URL: 'https://stub.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'stub',
      VITE_E2E_MOCK_AUTH: 'false',
      VITE_SENTRY_DSN: '',
    },
  },
});
