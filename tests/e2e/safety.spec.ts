import type { Page } from '@playwright/test';
import {
  expect,
  HOSPITAL_ID,
  MEDICINES,
  PATIENTS,
  PEOPLE,
  SECOND_NURSE,
  test,
  type Hospital,
} from './support/test';

const { kavitha, thomas } = PATIENTS;
type Medicine = (typeof MEDICINES)[keyof typeof MEDICINES];

const seedPrescription = ({ db }: Hospital, patient: { id: string }, medicine: Medicine) => {
  const prescription = db.seed('prescriptions', {
    hospital_id: HOSPITAL_ID,
    patient_id: patient.id,
    prescribed_by: PEOPLE.doctor.profileId,
    status: 'dispensed',
  });
  db.seed('prescription_items', {
    hospital_id: HOSPITAL_ID,
    prescription_id: prescription.id,
    medication_id: medicine.id,
    medication_name: medicine.name,
    dosage: '1 tablet',
    frequency: 'Twice a day',
    duration: '30 days',
    quantity: 60,
  });
  return prescription;
};

/** The doctor is at the medicines of a visit. */
async function openTreatment(hospital: Hospital, patient: { id: string }) {
  const visit = hospital.db.seed('consultations', {
    hospital_id: HOSPITAL_ID,
    patient_id: patient.id,
    doctor_id: PEOPLE.doctor.profileId,
    status: 'treatment_planning',
    current_step: 4,
    chief_complaint: 'Yearly check-up',
    diagnoses: [{ code: 'I10', description: 'Essential (primary) hypertension', type: 'final' }],
    started_at: hospital.now().toISOString(),
  });
  const page = await hospital.openAs('doctor', `/consultations/${String(visit.id)}`);
  await expect(page.getByRole('heading', { name: 'Treatment plan' })).toBeVisible();
  return page;
}

async function prescribe(page: Page, medicine: Medicine) {
  const order = page.getByRole('group', { name: 'New prescription' });
  await order.getByRole('combobox', { name: 'Medicine' }).fill(medicine.name.slice(0, 5));
  await order.getByRole('option', { name: new RegExp(medicine.name) }).click();
  await order.getByRole('button', { name: /^1 (tablet|capsule)$/ }).click();
  await order.getByRole('button', { name: 'Once a day', exact: true }).click();
  await order.getByLabel('For how many days').fill('5');
  await order.getByRole('button', { name: 'Add prescription' }).click();
}

/** "Next" keeps the doctor here as long as a safety question is open. */
const staysHere = async (page: Page) => {
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Safety review required')).toBeVisible();
  await expect(page.getByRole('group', { name: 'New prescription' })).toBeVisible();
};

const complete = async (page: Page) => {
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Complete consultation' }).click();
};

test('safety: a pair of medicines that must never go together cannot be sent', async ({
  hospital,
}) => {
  const { db } = hospital;
  db.seed('drug_interactions', {
    hospital_id: HOSPITAL_ID,
    drug1_name: 'Warfarin',
    drug1_rxcui: '11289',
    drug2_name: 'Aspirin',
    drug2_rxcui: '1191',
    severity: 'contraindicated',
    description: 'Major bleeding.',
    clinical_recommendation: 'Do not give together.',
    source: 'hospital',
  });
  seedPrescription(hospital, thomas, MEDICINES.warfarin);
  const page = await openTreatment(hospital, thomas);
  await prescribe(page, MEDICINES.aspirin);

  const checks = page.getByRole('region', { name: 'Medication safety checks' });
  await expect(checks.getByText('Cannot be overridden').first()).toBeVisible();
  await expect(checks).toContainText('Do not give together.');
  await staysHere(page);

  await page.getByRole('button', { name: /^Remove Aspirin/ }).click();
  await prescribe(page, MEDICINES.paracetamol);
  await complete(page);
  await expect(page.getByText(/Sent to the pharmacy: Paracetamol/)).toBeVisible();
  expect(db.find('prescriptions', { patient_id: thomas.id })).toHaveLength(2);
  expect(db.find('prescription_items', { medication_id: MEDICINES.aspirin.id })).toEqual([]);
});

test('safety: an allergy stops the order until the doctor writes why, and the pharmacist reads it', async ({
  hospital,
}) => {
  const page = await openTreatment(hospital, kavitha);
  await prescribe(page, MEDICINES.amoxicillin);
  const checks = page.getByRole('region', { name: 'Medication safety checks' });
  await expect(checks).toContainText(/Allergy Conflict: Amoxicillin.* vs Documented Penicillin/);
  await staysHere(page);

  const reason = 'Had amoxicillin twice since, no reaction. Told to stop at any rash.';
  await checks.getByLabel(/^Clinical override rationale/).fill(reason);
  await checks.getByRole('button', { name: 'Document' }).click();
  await complete(page);
  await expect(page.getByText(/Sent to the pharmacy: Amoxicillin/)).toBeVisible();

  const counter = await hospital.openAs('pharmacist', '/pharmacy');
  await counter.getByRole('button', { name: /^Review for Kavitha/ }).click();
  await expect(counter.getByRole('dialog')).toContainText(reason);
  await expect(
    counter.getByRole('button', { name: 'Approve & Release to Dispense' })
  ).toBeDisabled();
});

test('safety: when the current medicines cannot be read, the order waits', async ({ hospital }) => {
  hospital.breakDown('GET', /\/rest\/v1\/prescriptions\?/);
  const page = await openTreatment(hospital, thomas);
  await prescribe(page, MEDICINES.paracetamol);
  await expect(page.getByText(/existing prescriptions could not be loaded/).first()).toBeVisible();
  await staysHere(page);
  expect(hospital.db.rows('prescriptions')).toEqual([]);
});

test('safety: a dose needs the right wristband, and two nurses cannot give it twice', async ({
  hospital,
}) => {
  const { db } = hospital;
  seedPrescription(hospital, kavitha, MEDICINES.paracetamol);
  const address = `/hospital/nurse/medications?patient=${kavitha.id}`;
  const nurses = [
    await hospital.openAs('nurse', address),
    await hospital.openAs(SECOND_NURSE, address),
  ];
  for (const page of nurses) {
    await expect(page.getByText('Allergies: Penicillin').first()).toBeVisible();
    await page.getByRole('button', { name: `Give: Paracetamol for ${kavitha.name}` }).click();
    const dialog = page.getByRole('dialog');
    const wristband = dialog.getByLabel(/^Scan the wristband/);
    await wristband.fill(thomas.mrn);
    await dialog.getByRole('button', { name: 'Check' }).click();
    await expect(dialog.getByRole('checkbox', { name: /Right Patient/ })).not.toBeChecked();
    await expect(dialog.getByRole('button', { name: 'Record as given' })).toBeDisabled();
    await wristband.fill(kavitha.mrn);
    await dialog.getByRole('button', { name: 'Check' }).click();
    for (const right of ['Right Drug', 'Right Dose', 'Right Route', 'Right Time'])
      await dialog.getByRole('checkbox', { name: new RegExp(right) }).click();
  }
  await nurses[0].getByRole('button', { name: 'Record as given' }).click();
  await expect(nurses[0].getByRole('dialog')).toBeHidden();
  await nurses[1].getByRole('button', { name: 'Record as given' }).click();
  await expect(nurses[1].getByRole('dialog')).toContainText(/already|on the record/);
  expect(db.find('medication_administrations', { patient_id: kavitha.id })).toEqual([
    expect.objectContaining({ status: 'given', administered_by: PEOPLE.nurse.profileId }),
  ]);
});

test('safety: a dose that the record has an allergy to waits for a name', async ({ hospital }) => {
  seedPrescription(hospital, kavitha, MEDICINES.amoxicillin);
  const page = await hospital.openAs('nurse', `/hospital/nurse/medications?patient=${kavitha.id}`);
  await page.getByRole('button', { name: `Give: Amoxicillin for ${kavitha.name}` }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(
    'Do not give this yet. The record has an allergy to Penicillin.'
  );
  await dialog.getByLabel(/^Scan the wristband/).fill(kavitha.mrn);
  await dialog.getByRole('button', { name: 'Check' }).click();
  for (const right of ['Right Drug', 'Right Dose', 'Right Route', 'Right Time'])
    await dialog.getByRole('checkbox', { name: new RegExp(right) }).click();
  const record = dialog.getByRole('button', { name: 'Record as given' });
  await expect(record).toBeDisabled();
  await dialog.getByLabel(/^Who confirmed that it can be given/).fill('Dr Ananya Iyer');
  await record.click();
  await expect(dialog).toBeHidden();
  const [dose] = hospital.db.find('medication_administrations', { patient_id: kavitha.id });
  expect(dose.notes).toContain('Allergy on record: Penicillin. Given after Dr Ananya Iyer');
});

test('safety: a high-alert medicine waits for a second nurse', async ({ hospital }) => {
  seedPrescription(hospital, thomas, MEDICINES.warfarin);
  const page = await hospital.openAs('nurse', `/hospital/nurse/medications?patient=${thomas.id}`);
  await page.getByRole('button', { name: `Give: Warfarin for ${thomas.name}` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Scan the wristband/).fill(thomas.mrn);
  await dialog.getByRole('button', { name: 'Check' }).click();
  for (const right of ['Right Drug', 'Right Dose', 'Right Route', 'Right Time'])
    await dialog.getByRole('checkbox', { name: new RegExp(right) }).click();
  const record = dialog.getByRole('button', { name: 'Record as given' });
  await expect(record).toBeDisabled();
  await dialog.getByRole('combobox', { name: /^Witnessing nurse/ }).click();
  await page.getByRole('option', { name: SECOND_NURSE.name }).click();
  await expect(record).toBeDisabled();
  await dialog.getByLabel(/^Witness verifies 5 Rights/).click();
  await record.click();
  await expect(dialog).toBeHidden();
  expect(hospital.db.rows('medication_administrations')).toEqual([
    expect.objectContaining({ status: 'given', witness_id: SECOND_NURSE.profileId }),
  ]);
});

test('safety: a dose that is corrected after a broken connection replaces the first one', async ({
  hospital,
}) => {
  const { db } = hospital;
  const page = await openTreatment(hospital, thomas);
  // It reached the pharmacy, but the note does not know: the connection broke in between.
  const first = seedPrescription(hospital, thomas, MEDICINES.paracetamol);
  Object.assign(db.find('prescriptions', { id: first.id })[0], {
    status: 'pending',
    consultation_id: page.url().split('/').pop(),
  });

  await prescribe(page, MEDICINES.paracetamol);
  await complete(page);
  await expect(page.getByText(/Sent to the pharmacy: Paracetamol/)).toBeVisible();

  const [old, corrected, ...more] = db.find('prescriptions', { patient_id: thomas.id });
  expect(old).toMatchObject({ id: first.id, status: 'cancelled' });
  expect(corrected).toMatchObject({ status: 'pending' });
  expect(more).toEqual([]);
});
