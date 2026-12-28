import { choose, expect, PATIENTS, PEOPLE, test } from './support/test';

const { thomas } = PATIENTS;

/** Journey: the doctor signs, pharmacy and billing clear, the nurse lets the patient go. */
test('discharge: doctor, pharmacy, billing, nurse, each on their own screen @phone', async ({
  hospital,
}) => {
  const { db } = hospital;
  const page = `/workflow/discharge?patient=${thomas.id}`;
  const workflow = () => db.find('discharge_workflows', { patient_id: thomas.id })[0];
  const pharmacy = await hospital.openAs('pharmacist', '/workflow/discharge');
  const desk = await hospital.openAs('receptionist', '/workflow/discharge');
  const ward = await hospital.openAs('nurse', '/workflow/discharge');
  await expect(ward.getByText('No discharge is waiting for you')).toBeVisible();

  await test.step('the doctor signs', async () => {
    const doctor = await hospital.openAs('doctor', page);
    const dialog = doctor.getByRole('dialog');
    await expect(dialog).toContainText(thomas.name);
    await dialog.getByRole('button', { name: 'Sign and start' }).click();
    await expect(dialog.getByText('Write the diagnosis.')).toBeVisible();
    expect(workflow()).toBeUndefined();
    await dialog.getByLabel('Diagnosis').fill('Community acquired pneumonia');
    await choose(dialog, 'Going to', 'Home');
    await choose(dialog, 'Condition when leaving', 'Improved');
    await dialog.getByRole('button', { name: 'Sign and start' }).click();
    await expect(dialog).toBeHidden();
  });
  expect(workflow()).toMatchObject({ doctor_signed: true, status: 'staging' });

  await test.step('the pharmacy clears the medicines', async () => {
    await pharmacy.getByRole('button', { name: `Clear medicines for ${thomas.name}` }).click();
    const dialog = pharmacy.getByRole('dialog');
    await dialog.getByLabel(/the patient leaves without medicines/).click();
    await dialog.getByRole('button', { name: 'Clear the medicines' }).click();
    await expect(dialog).toBeHidden();
  });
  // One of the two is not enough: the nurse may not let the patient go yet.
  expect(workflow()).toMatchObject({ pharmacy_cleared: true, status: 'staging' });
  await expect(ward.getByText('Billing: waiting')).toBeVisible();
  await expect(ward.getByRole('button', { name: /^Release/ })).toHaveCount(0);

  await test.step('the front desk clears the bill, with a reason because there is none', async () => {
    await desk.getByRole('button', { name: `Clear bill for ${thomas.name}` }).click();
    const dialog = desk.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Clear the bill' }).click();
    await expect(dialog.getByLabel('Why is there no invoice?')).toHaveAttribute(
      'aria-invalid',
      'true'
    );
    expect(workflow().billing_cleared).toBe(false);
    await dialog.getByLabel('Why is there no invoice?').fill('Treated under the free camp');
    await dialog.getByRole('button', { name: 'Clear the bill' }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step('the nurse checks everything, then releases', async () => {
    await ward.getByRole('button', { name: `Release for ${thomas.name}` }).click();
    const dialog = ward.getByRole('dialog');
    await dialog.getByLabel('NEWS2 score now').fill('1');
    const boxes = await dialog.getByRole('checkbox').all();
    expect(boxes.length).toBeGreaterThan(4);
    for (const box of boxes) await expect(box).not.toBeChecked();
    for (const box of boxes.slice(1)) await box.click();
    await dialog.getByRole('button', { name: 'Release the patient' }).click();
    await expect(dialog.getByText('Not checked yet.')).toBeVisible();
    expect(workflow().status).toBe('in_progress');
    await boxes[0].click();
    await dialog.getByRole('button', { name: 'Release the patient' }).click();
    await expect(dialog).toBeHidden();
  });

  expect(workflow()).toMatchObject({
    status: 'completed',
    nurse_confirmed_by: PEOPLE.nurse.profileId,
  });
  await expect(ward.getByRole('region', { name: 'Finished in the last 7 days' })).toContainText(
    thomas.name
  );
});

test('discharge: a bill that is not paid holds the patient until somebody says why', async ({
  hospital,
}) => {
  const { db } = hospital;
  const hospital_id = db.rows('hospitals')[0].id;
  db.seed('invoices', {
    hospital_id,
    patient_id: thomas.id,
    invoice_number: 'INV-2603-0007',
    subtotal: 1200,
    total: 1200,
  });
  const { id } = db.seed('discharge_workflows', {
    hospital_id,
    patient_id: thomas.id,
    initiated_by: PEOPLE.doctor.profileId,
    status: 'staging',
    current_step: 'billing',
    doctor_signed: true,
    pharmacy_cleared: true,
  });
  const desk = await hospital.openAs('receptionist', '/workflow/discharge');
  await desk.getByRole('button', { name: `Clear bill for ${thomas.name}` }).click();
  const dialog = desk.getByRole('dialog');
  await expect(dialog).toContainText('Total due₹1,200.00');
  await dialog.getByRole('button', { name: 'Clear with ₹1,200.00 due' }).click();
  await expect(dialog.getByLabel(/^Why may the patient leave/)).toHaveAttribute(
    'aria-invalid',
    'true'
  );
  expect(db.find('discharge_workflows', { id })[0].billing_cleared).toBe(false);

  await dialog.getByLabel(/^Why may the patient leave/).fill('The insurer pays next week');
  await dialog.getByRole('button', { name: 'Clear with ₹1,200.00 due' }).click();
  await expect(dialog).toBeHidden();
  expect(db.find('discharge_workflows', { id })[0]).toMatchObject({
    billing_cleared: true,
    financial_details: { balance_due: 1200, reason: 'The insurer pays next week' },
  });
});
