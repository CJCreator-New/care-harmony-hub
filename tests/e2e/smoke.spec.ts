import { AUTHENTICATOR_CODE, expect, PASSWORD, PEOPLE, test, type Role } from './support/test';

/** The first page of each role, and something on it that only this role needs. */
const LANDING: Record<Role, { heading: string; content: string | RegExp }> = {
  admin: { heading: 'Dashboard', content: 'Needs attention' },
  doctor: { heading: 'Dashboard', content: 'Ready for consultation' },
  nurse: { heading: 'Nursing', content: /To prepare/ },
  receptionist: { heading: 'Front desk', content: 'Portal requests' },
  pharmacist: { heading: 'Dashboard', content: /prescriptions/i },
  lab_technician: { heading: 'Dashboard', content: /samples|orders/i },
  patient: { heading: 'My care', content: 'What to take' },
};

for (const [role, { heading, content }] of Object.entries(LANDING) as [
  Role,
  (typeof LANDING)[Role],
][]) {
  test(`${role}: signs in and lands on the right page @smoke`, async ({ hospital }) => {
    const person = PEOPLE[role];
    const page = await hospital.visit(role === 'patient' ? '/patient-login' : '/hospital/login');
    await page.getByLabel(/^Email/).fill(person.email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    if (role === 'admin' || role === 'doctor') {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Two-factor authentication');
      await page.getByLabel('Code').fill(AUTHENTICATOR_CODE);
      await page.getByRole('button', { name: 'Verify' }).click();
    }
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(page.getByRole('main').getByText(content).first()).toBeVisible();
  });
}

test('a wrong password or a wrong code lets nobody in @smoke', async ({ hospital }) => {
  const page = await hospital.visit('/hospital/login');
  await page.getByLabel(/^Email/).fill(PEOPLE.doctor.email);
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText(/password/i);

  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Code').fill('000000');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByText('Invalid TOTP code entered')).toBeVisible();
  // The password alone opens no page.
  await page.goto('/patients');
  await expect(page).toHaveURL(/\/hospital\/mfa-challenge$/);
});
