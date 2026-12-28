import type { Page } from '@playwright/test';
import { expect, HOSPITAL_ID, PATIENTS, test, type Hospital } from './support/test';

const { arjun } = PATIENTS;

/** An invoice that is already there, for the tests about paying. */
function seedInvoice({ db }: Hospital, total: number) {
  const invoice = db.seed('invoices', {
    hospital_id: HOSPITAL_ID,
    patient_id: arjun.id,
    invoice_number: 'INV-2603-0001',
    subtotal: total,
    total,
  });
  db.seed('invoice_items', {
    invoice_id: invoice.id,
    description: 'Consultation',
    quantity: 1,
    unit_price: total,
    total,
  });
  return invoice;
}

const openPayment = async (page: Page) => {
  await page
    .getByRole('button', { name: /^Take payment/ })
    .first()
    .click();
  return page.getByRole('dialog');
};

test('billing: an invoice is paid in cash with change, the rest by UPI, and the receipt adds up', async ({
  hospital,
}) => {
  const { db } = hospital;
  const desk = await hospital.openAs('receptionist', `/billing?patient=${arjun.id}`);

  await test.step('make the invoice', async () => {
    await desk.getByRole('button', { name: 'New invoice' }).click();
    const dialog = desk.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Add an item' }).click();
    await dialog.getByLabel('Description of item 1').fill('Consultation');
    await dialog.getByLabel('Unit price (₹) of item 1').fill('500');
    await dialog.getByRole('button', { name: 'Add another item' }).click();
    await dialog.getByLabel('Description of item 2').fill('Blood count');
    await dialog.getByLabel('Unit price (₹) of item 2').fill('250');
    await dialog.getByRole('button', { name: 'Create invoice' }).click();
  });
  // The invoice is saved first and its items after it, so this waits for the items.
  await expect.poll(() => db.rows('invoice_items')).toHaveLength(2);
  expect(db.rows('invoices')).toHaveLength(1);
  const [invoice] = db.rows('invoices');
  expect(invoice).toMatchObject({ patient_id: arjun.id, total: 750, paid_amount: 0 });
  expect(db.find('invoice_items', { invoice_id: invoice.id })).toHaveLength(2);

  await test.step('take a part in cash', async () => {
    const dialog = desk.getByRole('dialog');
    await dialog.getByLabel('Amount received (₹)').fill('300');
    await dialog.getByRole('button', { name: /^Record ₹300\.00 in cash/ }).click();
    await expect(dialog.getByRole('status')).toContainText('Still to pay₹450.00');
    await dialog.getByRole('button', { name: 'Done' }).click();
  });
  expect(db.find('invoices', { id: invoice.id })[0]).toMatchObject({ paid_amount: 300 });

  await test.step('take the rest: a note that is too large, and UPI', async () => {
    const dialog = await openPayment(desk);
    await dialog.getByLabel('Amount received (₹)').fill('200');
    await dialog.getByRole('button', { name: 'Add another way of paying' }).click();
    const [cash, upi] = [
      dialog.getByRole('group', { name: 'Payment 1' }),
      dialog.getByRole('group', { name: 'Payment 2' }),
    ];
    await expect(upi.getByLabel('Amount received (₹)')).toHaveValue('250');
    await upi.getByLabel(/^UPI/).fill('607512345678');
    await cash.getByLabel('Amount received (₹)').fill('500');
    await expect(dialog.getByText('Give ₹300.00 change')).toBeVisible();
    await dialog.getByRole('button', { name: /^Record ₹450\.00/ }).click();
    await expect(dialog.getByRole('status')).toContainText('Paid in full');
    await expect(dialog.getByText('Give ₹300.00 change')).toBeVisible();
    await dialog.getByRole('button', { name: 'Open the receipt' }).click();
  });

  expect(db.find('invoices', { id: invoice.id })[0]).toMatchObject({
    paid_amount: 750,
    status: 'paid',
  });
  expect(db.rows('payments').map((one) => [one.payment_method, one.amount])).toEqual([
    ['cash', 300],
    ['cash', 200], // what stays in the drawer, not the note that was handed over
    ['upi', 250],
  ]);

  const receipt = desk.getByRole('article', { name: /^Receipt for invoice/ });
  await expect(receipt).toContainText('Paid₹750.00');
  await expect(receipt).toContainText('Still to pay₹0.00');
  await expect(receipt).toContainText('607512345678');
});

test('billing: a button pressed twice, and a payment sent again on a bad line, count once', async ({
  hospital,
}) => {
  const { db } = hospital;
  const invoice = seedInvoice(hospital, 900);
  const desk = await hospital.openAs('receptionist', `/billing?patient=${arjun.id}`);

  const first = await openPayment(desk);
  await first.getByLabel('Amount received (₹)').fill('400');
  await first.getByRole('button', { name: /^Record ₹400\.00/ }).dblclick();
  await expect(first.getByRole('status')).toContainText('Still to pay₹500.00');
  await first.getByRole('button', { name: 'Done' }).click();
  expect(db.rows('payments')).toHaveLength(1);

  // The server stores the payment, but its answer is lost. The app may not take the money twice.
  const line = hospital.loseAnswer('POST', /\/payments/);
  const second = await openPayment(desk);
  await second.getByRole('button', { name: /^Record ₹500\.00/ }).click();
  await expect(second.getByRole('status')).toContainText('Paid in full');
  expect(line.happened).toBe(true);

  expect(db.rows('payments').map((one) => one.amount)).toEqual([400, 500]);
  expect(db.find('invoices', { id: invoice.id })[0]).toMatchObject({ paid_amount: 900 });
});

test('billing: two desks take the same bill: the second one sees it is paid', async ({
  hospital,
}) => {
  seedInvoice(hospital, 600);
  const [one, two] = [
    await hospital.openAs('receptionist', `/billing?patient=${arjun.id}`),
    await hospital.openAs('admin', `/billing?patient=${arjun.id}`),
  ];
  await expect(two.getByRole('button', { name: /^Take payment/ }).first()).toBeVisible();

  const dialog = await openPayment(one);
  await dialog.getByRole('button', { name: /^Record ₹600\.00/ }).click();
  await expect(dialog.getByRole('status')).toContainText('Paid in full');

  // No reload: the other desk hears of it.
  await expect(two.getByRole('button', { name: /^Take payment/ })).toHaveCount(0);
  expect(hospital.db.rows('payments')).toHaveLength(1);
});
