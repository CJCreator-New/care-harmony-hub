import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { decideRouteAccess, ROUTE_POLICIES } from '../../src/modules/rbac/lib/routePolicy';
import { expect, PATIENTS, PEOPLE, test, type Role } from './support/test';

const PATHS = ROUTE_POLICIES.map(({ path }) => path);
const heading = (page: Page) => page.getByRole('main').getByRole('heading', { level: 1 });

/** Goes to an address inside the running app, as a link does. A full load each time takes minutes. */
const go = (page: Page, path: string) =>
  page.evaluate((address) => {
    window.history.pushState({}, '', address);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);

/** The matrix comes from the policy table. What is tested is that every address keeps to it. */
for (const role of Object.keys(PEOPLE) as Role[])
  test(`access: ${role} opens the pages of the policy and no others`, async ({ hospital }) => {
    const page = await hospital.openAs(role, '/profile');
    const profile = (await heading(page).textContent()) ?? '';
    for (const path of PATHS.filter((one) => one !== '/profile')) {
      const isAllowed = decideRouteAccess(path, role).allowed;
      await test.step(`${path}: ${isAllowed ? 'opens' : 'is refused'}`, async () => {
        await go(page, path);
        if (isAllowed) {
          await expect(heading(page)).not.toHaveText(profile);
          await expect(heading(page)).not.toHaveText('Access Denied');
          expect(new URL(page.url()).pathname).toBe(path);
        } else {
          await expect(heading(page)).toHaveText('Access Denied');
        }
        await go(page, '/profile');
        await expect(heading(page)).toHaveText(profile);
      });
    }
    const links = page.getByRole('complementary').locator('a[href]');
    const addresses = await links.evaluateAll((all) => all.map((one) => one.getAttribute('href')!));
    expect(addresses.filter((one) => !decideRouteAccess(one, role).allowed)).toEqual([]);
  });

test('access: nobody opens a page without signing in', async ({ hospital }) => {
  const page = await hospital.visit('/hospital/forgot-password');
  for (const path of [...PATHS, '/notifications', `/patients/${PATIENTS.priya.id}`]) {
    await go(page, path);
    await expect(page, path).toHaveURL(/\/hospital\/login$/);
    await go(page, '/hospital/forgot-password');
    await expect(page).toHaveURL(/\/forgot-password$/);
  }
});

test('access: the search in the top bar finds a patient by name and by number', async ({
  hospital,
}) => {
  const { thomas } = PATIENTS;
  const page = await hospital.openAs('nurse');
  for (const words of ['kurian', thomas.mrn]) {
    await expect(heading(page)).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Search patients, orders and pages' }).fill(words);
    await page.getByRole('option', { name: new RegExp(thomas.name) }).click();
    await expect(page).toHaveURL(new RegExp(`/patients/${thomas.id}$`));
    await expect(heading(page)).toHaveText(thomas.name);
    await page.goto('/dashboard');
  }
});

test('access: old addresses open the page that took their place', async ({ hospital }) => {
  const routes = readFileSync('src/routes/routeDefinitions.tsx', 'utf8');
  const moved = [
    ...routes.matchAll(/path: '([^']+)',\s+element: <Navigate to="([^"]+)" replace \/>/g),
  ].map(([, from, to]) => ({ from, to }));
  expect(moved.length).toBe(routes.match(/element: <Navigate /g)!.length);

  const isPublic = (path: string) => /^\/(hospital|patient-)/.test(path);
  const visitor = await hospital.visit('/robots.txt');
  const admin = await hospital.openAs('admin');
  await visitor.goto('/quick-access');
  for (const { from, to } of moved) {
    const page = isPublic(to) ? visitor : admin;
    await go(page, from);
    await expect(page, `${from} opens ${to}`).toHaveURL(new RegExp(`${to}$`));
  }
});

test('access: somebody without a role waits for one, then gets in', async ({ hospital }) => {
  const { db } = hospital;
  const { userId } = PEOPLE.nurse;
  const [role] = db.rows('user_roles').splice(
    db.rows('user_roles').findIndex((row) => row.user_id === userId),
    1
  );
  const page = await hospital.openAs('nurse', '/patients');
  await expect(page.getByText('You have no role yet')).toBeVisible();
  await expect(page.getByText(PATIENTS.priya.name)).toBeHidden();
  db.seed('user_roles', role);
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByRole('link', { name: PATIENTS.priya.name })).toBeVisible();
});

test('access: an account that cannot be read is not taken for a new one', async ({ hospital }) => {
  const page = await hospital.openAs('nurse');
  await expect(heading(page)).toBeVisible();
  hospital.expectProblem(/Error fetching user data/);
  const { repair } = hospital.breakDown('GET', /\/rest\/v1\/profiles\?/);
  await page.reload();
  await expect(page.getByText('Your account could not be loaded')).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
  repair();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(heading(page)).toHaveText('Nursing');
});
