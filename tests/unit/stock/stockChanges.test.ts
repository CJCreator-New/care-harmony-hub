import { beforeEach, describe, expect, it, vi } from 'vitest';

import { parseExpiry, amount, stockProducts } from '@/components/inventory/stock';
import {
  addItem,
  adjustStock,
  editItem,
  putInStock,
  takeOffList,
} from '@/components/inventory/stockChanges';
import type { Medication } from '@/lib/hooks/pharmacy';
import { db, refusedWrites, resetDb, row } from '../pharmacyDb';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('../pharmacyDb')).supabase,
}));

const actor = { userId: 'user-1', profileId: 'profile-1', hospitalId: 'h1' };
const batch = (over: Partial<Medication> = {}): Medication => ({
  id: 'm1',
  hospital_id: 'h1',
  name: 'Metformin',
  generic_name: 'Metformin hydrochloride',
  category: 'antidiabetic',
  form: 'tablet',
  strength: '500 mg',
  unit: 'tablets',
  manufacturer: 'Example Pharma',
  current_stock: 40,
  minimum_stock: 50,
  unit_price: 2.5,
  expiry_date: '2027-06-30',
  batch_number: 'B1',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
});
/** The rows as a screen holds them. */
const seen = () => structuredClone(db.tables.medications) as Medication[];
const start = (...rows: Medication[]) => resetDb({ medications: rows, activity_logs: [] });
const stock = () =>
  db.tables.medications.map(({ batch_number, expiry_date, current_stock }) => [
    batch_number,
    expiry_date,
    current_stock,
  ]);
const log = () => db.tables.activity_logs.at(-1)!;

beforeEach(() => start(batch()));

describe('a delivery', () => {
  it('goes on the batch that it belongs to', async () => {
    expect(await putInStock(actor, batch(), 60, { batch: ' b1', expiry: '2027-06-30' })).toEqual({
      ok: true,
      medicationId: 'm1',
      before: 40,
      after: 100,
    });
    expect(stock()).toEqual([['B1', '2027-06-30', 100]]);
  });

  it('gets a row of its own when the batch is another one', async () => {
    const saved = await putInStock(actor, batch(), 60, { batch: 'B2', expiry: '2028-01-31' });
    expect(saved).toMatchObject({ ok: true, before: 0, after: 60 });
    expect(stock()).toEqual([
      ['B1', '2027-06-30', 40],
      ['B2', '2028-01-31', 60],
    ]);
    expect(refusedWrites()).toEqual([]);
    expect(stockProducts(seen())).toHaveLength(1);
  });

  it('uses the row of a batch that is finished', async () => {
    start(batch({ current_stock: 0, expiry_date: '2026-01-31' }));
    await putInStock(actor, batch(), 60, { batch: 'B2', expiry: '2028-01-31' });
    expect(stock()).toEqual([['B2', '2028-01-31', 60]]);
    expect(refusedWrites()).toEqual([]);
  });

  it('does not change the batch of a row that a colleague filled in the meantime', async () => {
    start(batch({ current_stock: 0 }));
    db.before = ({ table, operation, nth }) => {
      if (table === 'medications' && operation === 'select' && nth === 2)
        Object.assign(row('medications', 'm1'), { current_stock: 10, batch_number: 'B9' });
    };
    await putInStock(actor, batch(), 60, { batch: 'B2', expiry: '2028-01-31' });
    expect(stock()).toEqual([
      ['B9', '2027-06-30', 10],
      ['B2', '2028-01-31', 60],
    ]);
  });

  it('says so when nothing was saved', async () => {
    db.before = ({ operation }) => (operation === 'insert' ? { message: 'refused' } : undefined);
    expect(await putInStock(actor, batch(), 60, { batch: 'B2', expiry: null })).toEqual({
      ok: false,
      reason: 'the stock could not be changed',
    });
  });
});

describe('adjusting the stock', () => {
  it('keeps the reason, the note and both numbers in the activity log', async () => {
    const result = await adjustStock(actor, {
      batch: batch(),
      reason: 'broken',
      quantity: 4,
      note: ' Dropped a strip ',
    });
    expect(result).toEqual({ ok: true, before: 40, after: 36, isLogged: true });
    expect(log()).toMatchObject({
      user_id: 'user-1',
      hospital_id: 'h1',
      action_type: 'STOCK_ADJUSTED',
      entity_id: 'm1',
      old_values: { current_stock: 40 },
      new_values: { current_stock: 36 },
      details: {
        medicine: 'Metformin 500 mg',
        batch: 'B1',
        reason: 'Broken, spilt or lost',
        note: 'Dropped a strip',
      },
    });
    expect(refusedWrites()).toEqual([]);
  });

  it('refuses a count when the stock changed while the person was counting', async () => {
    row('medications', 'm1').current_stock = 30;
    const result = await adjustStock(actor, {
      batch: batch(),
      reason: 'counted',
      quantity: 38,
      note: '',
    });
    expect(result).toEqual({
      ok: false,
      reason: 'a colleague changed the stock to 30 in the meantime',
    });
    expect(db.tables.activity_logs).toEqual([]);
  });

  it('never goes below zero', async () => {
    const result = await adjustStock(actor, {
      batch: batch(),
      reason: 'expired',
      quantity: 41,
      note: '',
    });
    expect(result).toEqual({ ok: false, reason: 'only 40 left in stock' });
  });

  it('corrects a batch number or date without touching the stock', async () => {
    await adjustStock(actor, {
      batch: batch(),
      reason: 'relabel',
      quantity: 0,
      note: '',
      label: { batch: 'B7', expiry: '2027-07-31' },
    });
    expect(stock()).toEqual([['B7', '2027-07-31', 40]]);
    expect(log()).toMatchObject({
      old_values: { batch_number: 'B1', expiry_date: '2027-06-30' },
      new_values: { batch_number: 'B7', expiry_date: '2027-07-31' },
    });
    expect(refusedWrites()).toEqual([]);
  });

  it('says when the reason was not saved', async () => {
    db.before = ({ table }) => (table === 'activity_logs' ? { message: 'refused' } : undefined);
    expect(
      await adjustStock(actor, { batch: batch(), reason: 'returned', quantity: 5, note: '' })
    ).toMatchObject({ ok: true, after: 35, isLogged: false });
  });
});

describe('the stock list', () => {
  const fields = {
    name: 'Metformin',
    generic_name: null,
    category: null,
    form: 'tablet',
    strength: '500 mg',
    unit: 'tablets',
    manufacturer: null,
    minimum_stock: 80,
    unit_price: 3,
  };

  it('adds an item on live columns only', async () => {
    start();
    expect(
      await addItem(actor, fields, { quantity: 20, batch: 'B1', expiry: '2027-06-30' })
    ).toEqual({ ok: true, isLogged: true });
    expect(refusedWrites()).toEqual([]);
    expect(stock()).toEqual([['B1', '2027-06-30', 20]]);
  });

  it('changes all batches of the item', async () => {
    start(batch(), batch({ id: 'm2', batch_number: 'B2' }));
    const [product] = stockProducts(seen());
    expect(await editItem(actor, product, fields)).toEqual({ ok: true, isLogged: true });
    expect(db.tables.medications.map((one) => one.minimum_stock)).toEqual([80, 80]);
    expect(log()).toMatchObject({
      old_values: { minimum_stock: 50, unit_price: 2.5 },
      new_values: { minimum_stock: 80, unit_price: 3 },
    });
    expect(refusedWrites()).toEqual([]);
  });

  it('says so when a rule refused the change', async () => {
    const [product] = stockProducts([batch(), batch({ id: 'not-ours' })]);
    expect(await editItem(actor, product, fields)).toEqual({
      ok: false,
      reason: 'only 1 of 2 batches were changed',
    });
  });

  it('keeps an item that still has stock', async () => {
    expect(await takeOffList(actor, stockProducts([batch()])[0])).toMatchObject({ ok: false });
    start(batch({ current_stock: 0 }));
    expect(await takeOffList(actor, stockProducts(seen())[0])).toEqual({
      ok: true,
      isLogged: true,
    });
    expect(row('medications', 'm1').is_active).toBe(false);
  });
});

describe('what is printed on the pack', () => {
  it.each([
    ['08/2027', '2027-08-31'],
    ['8/27', '2027-08-31'],
    ['02-2028', '2028-02-29'],
    ['31/08/2027', '2027-08-31'],
    ['2027-08-15', '2027-08-15'],
    ['13/2027', null],
    ['Aug 2027', null],
    ['2027', null],
    ['31/02/2027', null],
    ['', null],
  ])('%s is %s', (text, date) => expect(parseExpiry(text)).toBe(date));

  it('names amounts', () => {
    expect([
      amount(1, 'tablets'),
      amount(1240, 'tablets'),
      amount(5, 'ml'),
      amount(2, null),
    ]).toEqual(['1 tablet', '1,240 tablets', '5 ml', '2 units']);
  });
});
