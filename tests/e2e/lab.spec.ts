import type { Page } from '@playwright/test';
import { expect, PATIENTS, PEOPLE, test, type Hospital } from './support/test';

const { thomas } = PATIENTS;
const TEST = 'Basic metabolic panel';
const ORDER = '60000000-0000-4000-8000-000000000001';

const seedOrder = ({ db }: Hospital, more = {}) =>
  db.seed('lab_orders', {
    id: ORDER,
    hospital_id: db.rows('hospitals')[0].id,
    patient_id: thomas.id,
    ordered_by: PEOPLE.doctor.profileId,
    test_name: TEST,
    test_category: 'Chemistry',
    status: 'pending',
    priority: 'urgent',
    ordered_at: db.now().toISOString(),
    ...more,
  });

const collected = (hospital: Hospital) => ({
  status: 'sample_collected',
  specimen_type: 'Venous blood',
  collected_at: hospital.now().toISOString(),
});

const criticalBar = (page: Page) =>
  page.getByRole('alert', { name: 'Critical results without a read-back' });

/** Journey: a dangerous value stays on every screen until a named person has read it back. */
test('lab: sample, critical result, read-back, and the red bar goes for everyone', async ({
  hospital,
}) => {
  const { db } = hospital;
  seedOrder(hospital);
  const order = () => db.find('lab_orders', { id: ORDER })[0];
  const lab = await hospital.openAs('lab_technician', '/laboratory');
  const doctor = await hospital.openAs('doctor');
  const nurse = await hospital.openAs('nurse');

  await test.step('the sample is taken from the right patient', async () => {
    await lab.getByRole('button', { name: `Collect sample for ${TEST}, ${thomas.name}` }).click();
    const dialog = lab.getByRole('dialog', { name: 'Collect sample' });
    await expect(dialog.getByText('Still to answer: the check of the patient.')).toBeVisible();
    await dialog.getByLabel(/^I compared the name and MRN/).click();
    await dialog.getByRole('button', { name: 'Save sample' }).click();
    await expect(dialog).toBeHidden();
  });
  expect(order()).toMatchObject({ status: 'sample_collected', specimen_type: 'Venous blood' });

  await test.step('the result is critical and must be checked before it is saved', async () => {
    await lab.getByRole('button', { name: `Enter result for ${TEST}, ${thomas.name}` }).click();
    const dialog = lab.getByRole('dialog', { name: 'Enter result' });
    await dialog.getByLabel('Potassium (K+)').fill('6.9');
    await dialog.getByLabel('Sodium (Na+)').fill('139');
    await expect(dialog.getByText(/^Critical: Potassium \(K\+\) 6\.9 mmol\/L/)).toBeVisible();
    const save = dialog.getByRole('button', { name: 'Save and record read-back' });
    await expect(save).toBeDisabled();
    await dialog.getByLabel(/^I repeated the test or checked the sample/).click();
    await save.click();
    await lab.getByRole('dialog', { name: 'Record the read-back' }).waitFor();
    await lab.getByRole('button', { name: 'Not yet' }).click();
  });
  expect(order()).toMatchObject({ status: 'completed', is_critical: true });
  const alert = () => db.find('lab_critical_alerts', { lab_order_id: ORDER })[0];
  expect(alert()).toMatchObject({ severity: 'critical_high', acknowledged_at: null });
  const told = () =>
    db
      .rows('lab_alert_escalations')
      .filter((row) => row.status === 'dispatched')
      .map((row) => row.escalation_level);
  expect(told()).toEqual(['primary']);

  await test.step('first the ordering doctor sees it, after five minutes everybody', async () => {
    await hospital.pass(1);
    await expect(criticalBar(lab)).toContainText(
      'Critical: Basic metabolic panel, Potassium (K+) 6.9 mmol/L'
    );
    await expect(criticalBar(doctor)).toContainText(thomas.name);
    await expect(criticalBar(nurse)).toBeHidden();
    await hospital.pass(5);
    await expect(criticalBar(nurse)).toContainText(
      'Critical: Basic metabolic panel, Potassium (K+) 6.9 mmol/L'
    );
  });
  expect(told()).toEqual(['primary', 'on_call']);

  await test.step('the read-back needs a name and the spoken words', async () => {
    await criticalBar(lab).getByRole('link', { name: 'Record read-back' }).click();
    const dialog = lab.getByRole('dialog', { name: 'Record the read-back' });
    const save = dialog.getByRole('button', { name: 'Save read-back' });
    await expect(save).toBeDisabled();
    await dialog.getByRole('radio', { name: 'Someone else' }).click();
    await dialog.getByLabel('Name *').fill('Dr Farhan Qureshi');
    await dialog.getByRole('radio', { name: 'Doctor', exact: true }).click();
    await dialog.getByRole('radio', { name: 'By phone' }).click();
    await expect(dialog.getByText('Still to answer: the read-back.')).toBeVisible();
    await expect(save).toBeDisabled();
    await dialog.getByLabel(/^They said the patient, the test and the result back/).click();
    await save.click();
    await expect(dialog).toBeHidden();
  });
  expect(alert()).toMatchObject({
    acknowledged_by: PEOPLE.lab_technician.profileId,
    acknowledgment_details: { read_back: { clinician_name: 'Dr Farhan Qureshi', confirmed: true } },
  });
  expect(db.find('lab_alert_escalations', { status: 'pending' })).toEqual([]);

  await test.step('the bar goes from every screen, and the doctor reads the result', async () => {
    await hospital.pass(1);
    for (const page of [lab, doctor, nurse]) await expect(criticalBar(page)).toBeHidden();
    await doctor.goto('/laboratory');
    await doctor.getByRole('button', { name: `View result for ${TEST}, ${thomas.name}` }).click();
    await expect(doctor.getByRole('dialog')).toContainText('6.9');
  });
});

test('lab: a rejected sample goes back to the nurses and the doctor hears about it', async ({
  hospital,
}) => {
  const { db } = hospital;
  seedOrder(hospital, collected(hospital));
  const lab = await hospital.openAs('lab_technician', '/laboratory');
  await lab.getByRole('button', { name: `Reject sample for ${TEST}, ${thomas.name}` }).click();
  const dialog = lab.getByRole('dialog', { name: 'Reject sample' });
  await dialog.getByRole('radio', { name: 'Haemolysed' }).click();
  await dialog.getByRole('radio', { name: 'Yes, urgent' }).click();
  await dialog.getByRole('button', { name: /^Reject/ }).click();
  await expect(dialog).toBeHidden();

  expect(db.find('lab_orders', { id: ORDER })[0]).toMatchObject({ status: 'pending' });
  const notices = {
    nurse: `New sample needed from ${thomas.name}`,
    doctor: `Sample rejected: ${thomas.name}`,
  };
  for (const role of ['nurse', 'doctor'] as const) {
    const page = await hospital.openAs(role);
    await page.getByRole('button', { name: /^Notifications/ }).click();
    await expect(page.getByRole('dialog')).toContainText(notices[role]);
    await expect(page.getByRole('dialog')).toContainText('Haemolysed');
  }
});

test('lab: the second result for the same sample is refused and what was typed stays', async ({
  hospital,
}) => {
  const { db } = hospital;
  seedOrder(hospital, { ...collected(hospital), test_name: 'HbA1c' });
  const both = [
    await hospital.openAs('lab_technician', '/laboratory'),
    await hospital.openAs('lab_technician', '/laboratory'),
  ];
  for (const [index, page] of both.entries()) {
    await page.getByRole('button', { name: /^Enter result for HbA1c/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Result *').fill(`${index + 5}.8 %, normal below 5.7`);
    // The app has no range for this test, so a person has to say it.
    await expect(dialog.getByText('Still to answer: whether it is critical.')).toBeVisible();
    await dialog.getByRole('radio', { name: 'No', exact: true }).click();
  }
  await both[0].getByRole('button', { name: 'Save result' }).click();
  await expect(both[0].getByRole('dialog')).toBeHidden();
  await both[1].getByRole('button', { name: 'Save result' }).click();
  await expect(both[1].getByText(/^Not saved\. This order has changed/)).toBeVisible();
  await expect(both[1].getByLabel('Result *')).toHaveValue('6.8 %, normal below 5.7');
  expect(db.find('lab_orders', { id: ORDER })[0].result_notes).toContain('5.8 %');
});
