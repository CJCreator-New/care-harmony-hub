import { choose, expect, PATIENTS, test } from './support/test';

const { priya, thomas } = PATIENTS;

/** Journey: the doctor orders, nobody is scanned before the questions, the report comes back. */
test('imaging: order, safety check, report', async ({ hospital }) => {
  const { db } = hospital;
  const room = await hospital.openAs('lab_technician', '/radiology');
  await expect(room.getByText('No scans ordered')).toBeVisible();
  const clinic = await hospital.openAs('doctor', '/radiology');

  await test.step('the doctor orders an X-ray', async () => {
    await clinic.getByRole('button', { name: 'Order a scan' }).first().click();
    const dialog = clinic.getByRole('dialog');
    await dialog.getByLabel('Search patients by name, MRN or phone').fill('Priya');
    await dialog.getByRole('button', { name: /Priya Sharma/ }).click();
    await dialog.getByRole('radio', { name: 'X-ray' }).click();
    await choose(dialog, 'Part of the body *', 'Chest');
    await dialog.getByLabel('Reason for the scan *').fill('Cough for four weeks');
    await dialog.getByRole('button', { name: 'Order scan' }).click();
    await expect(dialog).toBeHidden();
  });
  const order = () => db.find('lab_orders', { patient_id: priya.id })[0];
  expect(order()).toMatchObject({ status: 'pending' });

  await test.step('the scan waits until every question is answered', async () => {
    await hospital.pass(1); // the worklist reads itself again twice a minute
    await room.getByRole('button', { name: /^Safety check: .*Priya Sharma/ }).click();
    const dialog = room.getByRole('dialog');
    const start = dialog.getByRole('button', { name: 'Save and start scan' });
    await expect(dialog.getByText('Still to answer: name and MRN, pregnancy.')).toBeVisible();
    await expect(start).toBeDisabled();
    await dialog.getByLabel('I checked the name and MRN with the patient').click();
    await dialog.getByRole('radio', { name: 'Pregnant, or may be pregnant' }).click();
    await expect(dialog.getByText('Do not scan', { exact: true })).toBeVisible();
    await expect(start).toBeDisabled();
    await dialog.getByRole('radio', { name: 'Not pregnant, test negative' }).click();
    await start.click();
    await expect(dialog).toBeHidden();
  });
  expect(order().status).not.toBe('pending');

  await test.step('the report is written and signed', async () => {
    await room.getByRole('button', { name: /^Write report: .*Priya Sharma/ }).click();
    const dialog = room.getByRole('dialog');
    await dialog.getByLabel('Findings *').fill('Lungs are clear. The heart size is normal.');
    await dialog.getByRole('button', { name: 'Sign report' }).click();
    await expect(dialog.getByText('Write the impression.')).toBeVisible();
    await dialog.getByLabel('Impression *').fill('Normal chest X-ray.');
    await dialog.getByRole('button', { name: 'Sign report' }).click();
    await expect(dialog).toBeHidden();
  });
  expect(order().status).toBe('completed');

  await test.step('the doctor reads it', async () => {
    await hospital.pass(1);
    await clinic.getByRole('button', { name: /^View report: .*Priya Sharma/ }).click();
    await expect(clinic.getByRole('dialog')).toContainText('Normal chest X-ray.');
  });
});

test('imaging: a pacemaker keeps the patient out of the MRI room', async ({ hospital }) => {
  const { db } = hospital;
  const clinic = await hospital.openAs('doctor', '/radiology');
  await clinic.getByRole('button', { name: 'Order a scan' }).first().click();
  const form = clinic.getByRole('dialog');
  await form.getByLabel('Search patients by name, MRN or phone').fill('Thomas');
  await form.getByRole('button', { name: /Thomas Kurian/ }).click();
  await form.getByRole('radio', { name: 'MRI' }).click();
  await choose(form, 'Part of the body *', 'Head and brain');
  await form.getByRole('radio', { name: 'No contrast' }).click();
  await form.getByLabel('Reason for the scan *').fill('Headache with vomiting');
  await form.getByRole('button', { name: 'Order scan' }).click();
  await expect(form).toBeHidden();

  const room = await hospital.openAs('lab_technician', '/radiology');
  await room.getByRole('button', { name: /^Safety check: .*Thomas Kurian/ }).click();
  const check = room.getByRole('dialog');
  await check.getByLabel('I checked the name and MRN with the patient').click();
  const pacemaker = check.getByRole('radiogroup', { name: /^Pacemaker/ });
  for (const question of await check.getByRole('radiogroup').all())
    await question.getByRole('radio', { name: 'No', exact: true }).click();
  await expect(check.getByRole('button', { name: 'Save and start scan' })).toBeEnabled();
  await pacemaker.getByRole('radio', { name: 'Yes' }).click();
  await expect(check.getByText('Do not scan', { exact: true })).toBeVisible();
  await expect(check.getByRole('button', { name: 'Save and start scan' })).toBeDisabled();
  expect(db.find('lab_orders', { patient_id: thomas.id })[0].status).toBe('pending');
});
