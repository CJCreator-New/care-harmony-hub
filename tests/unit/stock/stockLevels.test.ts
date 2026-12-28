import { describe, expect, it } from 'vitest';

import {
  countStock,
  isExpiringSoon,
  isOutOfDate,
  productsOf,
  type StockRow,
} from '../../../supabase/functions/_shared/stockLevels';

const TODAY = '2026-12-28';
let id = 0;
const batch = (over: Partial<StockRow> = {}): StockRow => ({
  id: `m${++id}`,
  name: 'Metformin',
  strength: '500 mg',
  form: 'tablet',
  current_stock: 100,
  minimum_stock: 40,
  expiry_date: '2027-12-31',
  ...over,
});
const one = (...rows: StockRow[]) => productsOf(rows, TODAY)[0];

describe('what counts as stock', () => {
  it('counts the batches of one product together', () => {
    const products = productsOf(
      [
        batch({ current_stock: 30 }),
        batch({ name: 'metformin ', strength: '500mg', form: 'Tablet', current_stock: 25 }),
        batch({ strength: '1000 mg', current_stock: 5 }),
      ],
      TODAY
    );
    expect(products.map(({ usable, level }) => [usable, level])).toEqual([
      [55, 'ok'],
      [5, 'low'],
    ]);
  });

  it('never counts what is out of date', () => {
    expect(one(batch({ current_stock: 90, expiry_date: '2026-12-27' }))).toMatchObject({
      usable: 0,
      expired: 90,
      expiring: 0,
      level: 'out',
      toOrder: 80,
    });
  });

  it('can be used up to and including the expiry date', () => {
    expect(isOutOfDate({ expiry_date: TODAY }, TODAY)).toBe(false);
    expect(isExpiringSoon({ expiry_date: TODAY }, TODAY)).toBe(true);
    expect(isExpiringSoon({ expiry_date: '2027-01-27' }, TODAY)).toBe(true);
    expect(isExpiringSoon({ expiry_date: '2027-01-28' }, TODAY)).toBe(false);
    expect(isExpiringSoon({ expiry_date: null }, TODAY)).toBe(false);
  });

  it('is low at the minimum, and an order brings it to twice the minimum', () => {
    expect(one(batch({ current_stock: 41 }))).toMatchObject({ level: 'ok', toOrder: 0 });
    expect(one(batch({ current_stock: 40 }))).toMatchObject({ level: 'low', toOrder: 40 });
    expect(one(batch({ current_stock: 0 }))).toMatchObject({ level: 'out', toOrder: 80 });
  });

  it('does not order what the hospital keeps no minimum of', () => {
    expect(one(batch({ current_stock: 0, minimum_stock: 0 }))).toMatchObject({
      level: 'out',
      toOrder: 0,
    });
  });

  it('puts the batch to use first at the top and empty ones last', () => {
    const product = one(
      batch({ id: 'empty', current_stock: 0, expiry_date: '2027-01-01' }),
      batch({ id: 'later', expiry_date: '2028-01-31' }),
      batch({ id: 'none', expiry_date: null }),
      batch({ id: 'first', expiry_date: '2027-02-28' })
    );
    expect(product.batches.map((row) => row.id)).toEqual(['first', 'later', 'none', 'empty']);
  });

  it('counts each product once', () => {
    expect(
      countStock(
        productsOf(
          [
            batch({ current_stock: 0, expiry_date: '2026-01-31' }),
            batch({ current_stock: 60, expiry_date: '2027-01-10' }),
            batch({ name: 'Aspirin', current_stock: 0 }),
            batch({ name: 'Furosemide', current_stock: 10 }),
            batch({ name: 'Insulin', current_stock: 8, expiry_date: '2026-11-30' }),
          ],
          TODAY
        )
      )
    ).toEqual({ total: 4, out: 2, low: 1, expiring: 1, expired: 1 });
  });
});
