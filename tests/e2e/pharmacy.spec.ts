import type { Page } from '@playwright/test';
import {
  expect,
  HOSPITAL_ID,
  MEDICINES,
  PATIENTS,
  PEOPLE,
  test,
  type Hospital,
} from './support/test';

const { kavitha } = PATIENTS;
const { paracetamol } = MEDICINES;

function seedPrescription({ db }: Hospital, status: 'pending' | 'verified') {
  const prescription = db.seed('prescriptions', {
    hospital_id: HOSPITAL_ID,
    patient_id: kavitha.id,
    prescribed_by: PEOPLE.doctor.profileId,
    status,
  });
  const item = db.seed('prescription_items', {
    hospital_id: HOSPITAL_ID,
    prescription_id: prescription.id,
    medication_id: paracetamol.id,
    medication_name: 'Paracetamol 500 mg',
    dosage: '1 tablet',
    frequency: 'Three times a day',
    duration: '3 days',
    instructions: 'After food',
    quantity: 9,
  });
  return { prescription, item };
}

const stock = ({ db }: Hospital) => db.find('medications', { id: paracetamol.id })[0].current_stock;

const openDispense = async (page: Page) => {
  await page.getByRole('button', { name: /^Dispense for/ }).click();
  return dispenseDialog(page);
};

const dispenseDialog = async (page: Page) => {
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Quantity to give of Paracetamol 500 mg')).toBeVisible();
  return dialog;
};

const tickAndDispense = async (dialog: ReturnType<Page['getByRole']>, button = 'Dispense') => {
  await dialog.getByLabel('I checked the patient’s name and MRN').click();
  await dialog.getByLabel(/^I checked the medicine, expiry date/).click();
  await dialog.getByRole('button', { name: button, exact: true }).click();
};

/** Journey: from the doctor's prescription to the words the patient reads at home. */
test('pharmacy: check, dispense, stock goes down, the patient reads plain words', async ({
  hospital,
}) => {
  const { db } = hospital;
  const { prescription, item } = seedPrescription(hospital, 'pending');
  const saved = () => db.find('prescriptions', { id: prescription.id })[0];
  const counter = await hospital.openAs('pharmacist', '/pharmacy');

  await test.step('nothing is dispensed before the check', async () => {
    await expect(counter.getByText('To check').first()).toBeVisible();
    await expect(counter.getByRole('button', { name: /^Dispense for/ })).toHaveCount(0);
    await counter.getByRole('button', { name: /^Review for/ }).click();
    const dialog = counter.getByRole('dialog');
    await expect(dialog.getByText('Penicillin').first()).toBeVisible();
    await expect(dialog.getByText('No blocking findings')).toBeVisible();
    await dialog.getByRole('button', { name: 'Approve & Release to Dispense' }).click();
    await expect.poll(() => saved().status).toBe('verified');
  });

  await test.step('the medicine leaves the stock once', async () => {
    const dialog = await dispenseDialog(counter); // it follows on the check
    await dialog.getByRole('button', { name: 'Dispense', exact: true }).click();
    await expect(dialog.getByText('Check who the patient is')).toBeVisible();
    expect(stock(hospital)).toBe(500);
    await tickAndDispense(dialog);
    await expect.poll(() => saved().status).toBe('dispensed');
  });
  await expect.poll(() => stock(hospital)).toBe(491);
  await expect
    .poll(() => db.find('prescription_items', { id: item.id })[0].is_dispensed)
    .toBe(true);

  await test.step('the patient reads what to do', async () => {
    const home = await hospital.openAs('patient', '/patient/prescriptions');
    await expect(home.getByText('Paracetamol 500 mg').first()).toBeVisible();
    await expect(
      home.getByText('1 tablet, three times a day, after food, for 3 days').first()
    ).toBeVisible();
  });
});

test('pharmacy: too little stock gives a part, and the rest stays in the queue', async ({
  hospital,
}) => {
  const { db } = hospital;
  const { prescription } = seedPrescription(hospital, 'verified');
  db.find('medications', { id: paracetamol.id })[0].current_stock = 4;
  const counter = await hospital.openAs('pharmacist', '/pharmacy');
  const dialog = await openDispense(counter);

  await dialog.getByLabel('Quantity to give of Paracetamol 500 mg').fill('9');
  await tickAndDispense(dialog);
  await expect(dialog.getByLabel('Quantity to give of Paracetamol 500 mg')).toHaveAttribute(
    'aria-invalid',
    'true'
  );
  expect(stock(hospital)).toBe(4);

  await dialog.getByLabel('Quantity to give of Paracetamol 500 mg').fill('4');
  await dialog.getByLabel('Reason').fill('The delivery comes tomorrow');
  await dialog.getByRole('button', { name: 'Dispense part' }).click();
  await expect
    .poll(() => db.find('prescriptions', { id: prescription.id })[0].status)
    .toBe('partially_dispensed');
  await expect.poll(() => stock(hospital)).toBe(0);
});

test('pharmacy: two pharmacists with the same prescription dispense it once', async ({
  hospital,
}) => {
  seedPrescription(hospital, 'verified');
  const [one, two] = [
    await hospital.openAs('pharmacist', '/pharmacy'),
    await hospital.openAs('pharmacist', '/pharmacy'),
  ];
  const [first, second] = [await openDispense(one), await openDispense(two)];
  await tickAndDispense(first);
  await expect.poll(() => stock(hospital)).toBe(491);

  await tickAndDispense(second);
  await expect(second.getByText('Not dispensed')).toBeVisible();
  expect(stock(hospital)).toBe(491);
});
