import { beforeEach, describe, expect, it } from 'vitest';

import { checkLowStock, ORDER_LIST } from '../../../supabase/functions/check-low-stock/service';
import { countStock, productsOf } from '../../../supabase/functions/_shared/stockLevels';
import { db, refusedWrites, resetDb, supabase } from '../pharmacyDb';

const HOSPITAL = 'h1';
const TODAY = '2026-12-28';
const medication = (id: string, over: object = {}) => ({
  id,
  hospital_id: HOSPITAL,
  name: id,
  strength: null,
  form: null,
  current_stock: 100,
  minimum_stock: 20,
  expiry_date: '2028-01-31',
  is_active: true,
  ...over,
});
/** Allowed by both versions of the notifications CHECK (20260204000011 and 20260223100000). */
const TYPES = [
  'appointment_reminder',
  'lab_results',
  'invoice',
  'system',
  'message',
  'alert',
  'task',
];
const CATEGORIES = ['clinical', 'administrative', 'billing', 'system', 'communication'];

const check = () =>
  checkLowStock({
    hospitalId: HOSPITAL,
    today: TODAY,
    db: supabase,
    readMedications: (from, to) =>
      supabase
        .from('medications')
        .select()
        .eq('hospital_id', HOSPITAL)
        .eq('is_active', true)
        .order('id')
        .range(from, to),
  });

beforeEach(() =>
  resetDb({
    medications: [
      medication('at-minimum', { current_stock: 20 }),
      medication('below', { current_stock: 5 }),
      medication('expired-only', { expiry_date: '2026-11-30' }),
      medication('fine'),
      medication('off-the-list', { current_stock: 0, is_active: false }),
      medication('elsewhere', { current_stock: 0, hospital_id: 'h2' }),
    ],
    user_roles: [
      { user_id: 'u1', role: 'pharmacist', hospital_id: HOSPITAL },
      { user_id: 'u1', role: 'admin', hospital_id: HOSPITAL },
      { user_id: 'u2', role: 'admin', hospital_id: HOSPITAL },
      { user_id: 'u3', role: 'nurse', hospital_id: HOSPITAL },
      { user_id: 'left', role: 'pharmacist', hospital_id: HOSPITAL },
    ],
    profiles: ['u1', 'u2', 'u3'].map((user_id) => ({
      id: user_id,
      user_id,
      hospital_id: HOSPITAL,
    })),
    notifications: [],
  })
);

describe('check-low-stock', () => {
  it('counts what the inventory page counts', async () => {
    const page = countStock(
      productsOf(
        db.tables.medications.filter(
          (one) => one.is_active && one.hospital_id === HOSPITAL
        ) as never,
        TODAY
      )
    );
    expect(await check()).toMatchObject({
      outOfStock: page.out,
      lowStock: page.low,
      expired: page.expired,
    });
    expect(page).toMatchObject({ out: 1, low: 2, expired: 1 });
  });

  it('leaves each pharmacist and administrator one notice that the database accepts', async () => {
    expect(await check()).toMatchObject({ told: 2, alreadyTold: 0 });
    expect(refusedWrites()).toEqual([]);
    expect(db.tables.notifications.map((notice) => notice.recipient_id)).toEqual(['u1', 'u2']);
    const [notice] = db.tables.notifications;
    expect(TYPES).toContain(notice.type);
    expect(CATEGORIES).toContain(notice.category);
    expect(notice.message).toBe(
      '1 medicine is out of stock, 2 are low, 1 has batches that are out of date.'
    );
  });

  it('does not pile up notices that nobody has read', async () => {
    await check();
    db.tables.notifications[0].is_read = false;
    db.tables.notifications[1].is_read = true;
    expect(await check()).toMatchObject({ told: 1, alreadyTold: 1 });
    expect(db.tables.notifications.every((one) => one.action_url === ORDER_LIST)).toBe(true);
  });

  it('fails when the notice was not saved, and does not say that people were told', async () => {
    db.before = ({ table, operation }) =>
      table === 'notifications' && operation === 'insert' ? { message: 'refused' } : undefined;
    await expect(check()).rejects.toMatchObject({ message: 'refused' });
  });

  it('counts more than 1000 rows', async () => {
    db.tables.medications = Array.from({ length: 1003 }, (_, index) =>
      medication(`m${index}`, { current_stock: 0 })
    );
    expect(await check()).toMatchObject({ outOfStock: 1003 });
  });
});
