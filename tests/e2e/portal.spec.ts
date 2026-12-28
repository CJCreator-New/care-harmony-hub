import { choose, expect, HOSPITAL_ID, PATIENTS, PEOPLE, test } from './support/test';

/** Journey: a patient asks for a visit at home, the front desk gives a time, the patient sees it. */
test('portal: request a visit, get a time @phone', async ({ hospital }) => {
  const { db } = hospital;
  const desk = await hospital.openAs('receptionist');
  await expect(desk.getByText('No requests waiting for an answer.')).toBeVisible();
  const home = await hospital.openAs('patient');

  await test.step('the patient asks', async () => {
    await home.getByRole('button', { name: 'Request a visit' }).first().click();
    const dialog = home.getByRole('dialog');
    await choose(dialog, 'What is it for? (required)', 'Follow-up Visit');
    await dialog.getByLabel('Preferred date (required)').click();
    await home.getByRole('gridcell', { name: '19', exact: true }).click();
    await dialog.getByLabel('Reason for visit').fill('My blood pressure is high in the morning');
    await dialog.getByRole('button', { name: 'Send request' }).click();
    await expect(dialog).toBeHidden();
  });
  const [request] = db.rows('appointment_requests');
  expect(request).toMatchObject({
    patient_id: PATIENTS.kavitha.id,
    preferred_date: '2026-03-19',
    status: 'pending',
  });
  await expect(home.getByText('Request sent').first()).toBeVisible();

  await test.step('the front desk gives a time', async () => {
    await hospital.pass(1); // the desk looks for new requests twice a minute
    await desk
      .getByRole('button', { name: `Confirm the request from ${PATIENTS.kavitha.name}` })
      .click();
    const dialog = desk.getByRole('dialog');
    await choose(dialog, /^Doctor/, /Ananya Iyer/);
    await dialog.getByLabel(/^Time/).fill('11:15');
    await dialog.getByRole('button', { name: 'Book appointment' }).click();
    await expect(dialog).toBeHidden();
  });
  expect(db.find('appointment_requests', { id: request.id })[0].status).toBe('approved');
  expect(db.rows('appointments')).toEqual([
    expect.objectContaining({
      patient_id: PATIENTS.kavitha.id,
      doctor_id: PEOPLE.doctor.profileId,
      scheduled_date: '2026-03-19',
      scheduled_time: expect.stringMatching(/^11:15/),
    }),
  ]);

  await test.step('the patient sees the time', async () => {
    await home.reload();
    await expect(home.getByText('Thu 19 Mar 2026, 11:15')).toBeVisible();
  });
});

test('portal: two desks answer one request, and the patient gets one appointment', async ({
  hospital,
}) => {
  const { db } = hospital;
  const request = db.seed('appointment_requests', {
    hospital_id: HOSPITAL_ID,
    patient_id: PATIENTS.kavitha.id,
    appointment_type: 'follow_up',
    preferred_date: '2026-03-19',
    status: 'pending',
  });
  const desk = await hospital.openAs('receptionist');
  // The other desk is faster, after this one has checked that the request is open.
  await desk.route(/rest\/v1\/appointments/, async (route) => {
    if (route.request().method() === 'POST')
      Object.assign(db.find('appointment_requests', { id: request.id })[0], { status: 'approved' });
    await route.fallback();
  });
  await desk
    .getByRole('button', { name: `Confirm the request from ${PATIENTS.kavitha.name}` })
    .click();
  const dialog = desk.getByRole('dialog');
  await choose(dialog, /^Doctor/, /Ananya Iyer/);
  await dialog.getByLabel(/^Time/).fill('11:15');
  await dialog.getByRole('button', { name: 'Book appointment' }).click();

  await expect(desk.getByText(/Your booking was not kept/).first()).toBeVisible();
  expect(db.rows('appointments').map((one) => one.status)).toEqual(['cancelled']);
});
