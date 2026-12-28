import { expect, MEDICINES, PEOPLE, test } from './support/test';

/** Journey: from the front desk to the end of the visit. Every step is seen by the next person. */
test('walk-in: check-in, preparation, consultation, orders @smoke @phone', async ({ hospital }) => {
  const { db } = hospital;
  const desk = await hospital.openAs('receptionist');
  const ward = await hospital.openAs('nurse');
  const clinic = await hospital.openAs('doctor');
  await expect(ward.getByRole('heading', { name: 'To prepare' })).toBeVisible();
  await expect(clinic.getByText('No patients ready')).toBeVisible();

  await test.step('the front desk registers a new person and gives a number', async () => {
    await desk.getByRole('button', { name: 'Check in', exact: true }).click();
    const dialog = desk.getByRole('dialog');
    await dialog.getByLabel('Search patients by name, MRN or phone').fill('Savitri Pillai');
    await dialog.getByRole('button', { name: 'Not on the list? Register a new patient' }).click();
    await expect(dialog.getByLabel('First name')).toHaveValue('Savitri');
    await dialog.getByLabel('Age').fill('52');
    await dialog.getByText('Female', { exact: true }).click();
    await dialog.getByLabel('Reason for visit').fill('Fever for three days');
    await dialog.getByRole('button', { name: 'Register and add to queue' }).click();
    await expect(dialog.getByRole('status')).toHaveText('Queue number#1');
  });

  const [patient] = db.find('patients', { first_name: 'Savitri' });
  const [visit] = db.find('patient_queue', { patient_id: patient.id });
  expect(patient).toMatchObject({ last_name: 'Pillai', gender: 'female' });
  expect(visit).toMatchObject({ status: 'waiting', queue_number: 1 });

  await test.step('the nurse sees the patient arrive, and prepares them', async () => {
    // The page was open before the check-in: the patient comes to it without a reload.
    await ward.getByRole('button', { name: 'Start prep for Savitri Pillai' }).click();
    const dialog = ward.getByRole('dialog');
    await dialog.getByLabel('Systolic BP').fill('128');
    await dialog.getByLabel('Diastolic BP').fill('82');
    await dialog.getByLabel('Heart rate').fill('96');
    await dialog.getByLabel('SpO2').fill('97');
    await dialog.getByLabel('Temperature').fill('38.4');
    await dialog.getByLabel('Respiratory rate').fill('18');
    await dialog.getByLabel('Why did the patient come today?').fill('Fever and sore throat');
    await dialog.getByLabel('New allergies').fill('Sulfa');
    await dialog.getByLabel('I asked about medicines').click();
    await dialog.getByRole('button', { name: 'Mark ready for doctor' }).click();
    await expect(dialog).toBeHidden();
  });

  expect(db.find('patients', { id: patient.id })[0].allergies).toEqual(['Sulfa']);
  expect(db.find('vital_signs', { patient_id: patient.id })).toEqual([
    expect.objectContaining({ temperature: 38.4, recorded_by: PEOPLE.nurse.profileId }),
  ]);

  await test.step('the doctor sees the patient and writes the note', async () => {
    const ready = clinic.getByRole('region', { name: 'Ready for consultation' });
    await expect(ready).toContainText('Savitri Pillai');
    await ready.getByRole('button', { name: 'See next patient' }).click();
    await expect(clinic).toHaveURL(/\/consultations\//);
    await expect(clinic.getByText(/Sulfa/).first()).toBeVisible();
    await clinic
      .getByRole('textbox', { name: 'Chief complaint' })
      .fill('Fever and sore throat for three days');
    await clinic.getByRole('button', { name: 'Use these vitals' }).click();
    await expect(clinic.getByLabel('Heart rate (/min)')).toHaveValue('96');
    await clinic.getByRole('button', { name: 'Next' }).click();
    await clinic.getByRole('button', { name: 'Next' }).click();
    await clinic.getByLabel('Add a diagnosis').fill('J06');
    await clinic.getByRole('button', { name: /J06\.9/ }).click();
    await clinic.getByRole('button', { name: 'Next' }).click();
  });

  await test.step('the doctor prescribes and orders a test, then completes the visit', async () => {
    const order = clinic.getByRole('group', { name: 'New prescription' });
    await order.getByRole('combobox', { name: 'Medicine' }).fill('parac');
    await order.getByRole('option', { name: /Paracetamol/ }).click();
    await order.getByRole('button', { name: '1 tablet' }).click();
    await order.getByRole('button', { name: 'Three times a day' }).click();
    await order.getByLabel('For how many days').fill('3');
    await order.getByRole('button', { name: 'Add prescription' }).click();
    await expect(clinic.getByRole('list', { name: 'Medicines added' })).toContainText(
      'Paracetamol'
    );
    await clinic.getByRole('button', { name: 'CBC', exact: true }).click();
    await clinic.getByRole('button', { name: 'Next' }).click();
    await clinic.getByRole('button', { name: 'Complete consultation' }).click();
    await expect(clinic.getByText(/Sent to the pharmacy: Paracetamol/)).toBeVisible();
    await expect(clinic.getByText(/Sent to the laboratory: /)).toBeVisible();
  });

  const [consultation] = db.find('consultations', { patient_id: patient.id });
  expect(consultation).toMatchObject({
    status: 'completed',
    doctor_id: PEOPLE.doctor.profileId,
    chief_complaint: '__ENCRYPTED__v1', // the words themselves are stored encrypted
  });
  const [prescription] = db.find('prescriptions', { patient_id: patient.id });
  expect(prescription).toMatchObject({ status: 'pending', consultation_id: consultation.id });
  expect(db.find('prescription_items', { prescription_id: prescription.id })).toEqual([
    expect.objectContaining({ medication_id: MEDICINES.paracetamol.id, quantity: 9 }),
  ]);
  expect(db.find('lab_orders', { patient_id: patient.id })).toHaveLength(1);
  expect(db.find('patient_queue', { id: visit.id })[0].status).toBe('completed');

  await test.step('nobody has the patient on a waiting list any more', async () => {
    await expect(ward.getByText('Savitri Pillai')).toHaveCount(0);
    await clinic.getByRole('link', { name: 'Back to my dashboard' }).click();
    await expect(clinic.getByText('No patients ready')).toBeVisible();
  });

  await test.step('the finished note can be read again', async () => {
    await clinic.goto(`/consultations/${consultation.id}`);
    await expect(clinic.getByText('Finalized record')).toBeVisible();
    await expect(clinic.getByText('Fever and sore throat for three days').first()).toBeVisible();
  });
});
