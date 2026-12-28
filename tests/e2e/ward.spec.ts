import type { Page } from '@playwright/test';
import { expect, HOSPITAL_ID, PATIENTS, PEOPLE, test } from './support/test';

const { arjun, thomas } = PATIENTS;

/** Opens "Record vitals" on the nurse's first page and fills in the form. */
async function fillVitals(page: Page, patient: { name: string }, vitals: Record<string, string>) {
  await page.getByRole('button', { name: 'Record vitals' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Search patients by name, MRN or phone').fill(patient.name);
  await dialog.getByRole('button', { name: new RegExp(patient.name) }).click();
  for (const [label, value] of Object.entries(vitals)) await dialog.getByLabel(label).fill(value);
  return dialog;
}

test('ward: a dangerous reading reaches the doctor at once @phone', async ({ hospital }) => {
  const doctor = await hospital.openAs('doctor');
  const nurse = await hospital.openAs('nurse');
  const dialog = await fillVitals(nurse, thomas, { SpO2: '84', 'Heart rate': '128' });
  await expect(dialog.getByText(/SpO2/).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Save vitals' }).click();
  await expect(dialog.getByText('Vitals recorded')).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  expect(hospital.db.find('vital_signs', { patient_id: thomas.id })).toHaveLength(1);
  // The notice comes up on the doctor's page by itself.
  await expect(doctor.getByText(new RegExp(`${thomas.name}.*SpO2.*84`)).first()).toBeVisible();
});

test('ward: vitals written without a connection are kept, and sent once @phone', async ({
  hospital,
}) => {
  const saved = () => hospital.db.find('vital_signs', { patient_id: arjun.id });
  const page = await hospital.openAs('nurse');
  await expect(page.getByRole('heading', { name: 'Nursing' })).toBeVisible();

  await test.step('they wait on the device', async () => {
    const dialog = await fillVitals(page, arjun, { 'Heart rate': '78', Temperature: '37.1' });
    await hospital.connection(page, 'lost');
    await dialog.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Only on this device: 1')).toBeVisible();
  });
  expect(saved()).toEqual([]);

  await test.step('signing out warns that they would be lost', async () => {
    await page.getByRole('button', { name: /^Account menu/ }).click();
    await page.getByRole('menuitem', { name: /^(Sign out|Log ?out)/ }).click();
    const warning = page.getByRole('alertdialog', { name: 'Sign out and lose these?' });
    await expect(warning).toContainText(arjun.name);
    await warning.getByRole('button', { name: 'Stay signed in' }).click();
    await expect(page.getByText('Only on this device: 1')).toBeVisible();
  });

  await test.step('they go when the connection is back, once, also when an answer is lost', async () => {
    const line = hospital.loseAnswer('POST', /\/rest\/v1\/vital_signs/);
    await hospital.connection(page, 'back');
    await expect.poll(() => line.happened).toBe(true);
    await expect(page.getByText(/The last try failed/)).toBeVisible();
    await page.getByRole('button', { name: 'Send now' }).click();
    await expect(page.getByText(/Only on this device/)).toBeHidden();
  });
  expect(saved()).toEqual([
    expect.objectContaining({ heart_rate: 78, recorded_by: PEOPLE.nurse.profileId }),
  ]);
});

test('ward: the list still updates by itself after a visit to another page', async ({
  hospital,
}) => {
  const { db } = hospital;
  const page = await hospital.openAs('nurse');
  await expect(page.getByRole('heading', { name: 'Nursing' })).toBeVisible();
  const menu = page.getByRole('navigation', { name: 'Main navigation' });
  await menu.getByRole('link', { name: 'Messages' }).click();
  await expect(page).toHaveURL(/\/messages$/);
  await menu.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page.getByRole('heading', { name: 'Nursing' })).toBeVisible();
  await hospital.pass(1);

  db.seed('patient_queue', {
    hospital_id: HOSPITAL_ID,
    patient_id: arjun.id,
    queue_number: 1,
    status: 'waiting',
    check_in_time: hospital.now().toISOString(),
  });
  await expect(page.getByRole('button', { name: `Start prep for ${arjun.name}` })).toBeVisible();
});

/** What a shared computer may still hold after sign-out: the look of the app, nothing else. */
const HARMLESS = ['caresync-theme', 'sidebar-collapsed'];

test('ward: after signing out, nothing about patients is left in the browser', async ({
  hospital,
}) => {
  const page = await hospital.openAs('nurse');
  await expect(page.getByRole('heading', { name: 'Nursing' })).toBeVisible();
  await page.evaluate(async () => {
    const words = JSON.stringify({ patient: 'Thomas Kurian' });
    for (const key of ['care-harmony-offline-cache', 'offline_patients_cache', 'preferredRole'])
      localStorage.setItem(key, words);
    localStorage.setItem('caresync-theme', 'dark');
    sessionStorage.setItem('form_session_patient-registration', words);
    await (await caches.open('supabase-api')).put('/patients', new Response(words));
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('care-harmony-cache', 1);
      request.onsuccess = () => resolve(request.result.close());
      request.onerror = reject;
    });
  });

  await page.getByRole('button', { name: 'Logout from application' }).click();
  await expect(page).toHaveURL(/\/hospital/);
  const left = () =>
    page.evaluate(async () => ({
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
      stored: await caches.keys(),
      databases: (await indexedDB.databases()).map(({ name }) => name),
    }));
  await expect.poll(async () => (await left()).databases).toEqual([]);
  const { local, session, stored } = await left();
  expect({ local: local.filter((key) => !HARMLESS.includes(key)), session, stored }).toEqual({
    local: [],
    session: [],
    stored: [],
  });
  await page.goto('/patients');
  await expect(page).toHaveURL(/\/hospital\/login$/);
});

test('ward: a screen nobody touches asks first, then signs out', async ({ hospital }) => {
  const page = await hospital.openAs('nurse');
  await expect(page.getByRole('heading', { name: 'Nursing' })).toBeVisible();
  await hospital.pass(26);
  await expect(page.getByRole('alertdialog', { name: 'Are you still there?' })).toBeVisible();
  await hospital.pass(5);
  await expect(page).toHaveURL(/\/hospital\/login$/);
});
