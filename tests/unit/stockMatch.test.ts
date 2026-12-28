/** Which stock item a medicine comes from. Not found used to count as "999 in stock". */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('./pharmacyDb')).supabase,
}));

import { db, resetDb, row } from './pharmacyDb';
import {
  asFreeText,
  changeStock,
  isExpired,
  isGivenRecord,
  itemProgress,
  matchDoubt,
  needsSecondCheck,
  substitutesFor,
  suggestStock,
  type StockItem,
} from '@/modules/prescription-dispensing';

const stock = (id: string, name: string, strength: string, more: Partial<StockItem> = {}) =>
  ({
    id,
    name,
    generic_name: null,
    strength,
    form: 'tablet',
    unit: 'tablets',
    current_stock: 100,
    expiry_date: '2099-01-31',
    batch_number: null,
    ...more,
  }) as StockItem;
const rx = (medication_name: string, dosage = '1 tablet', medication_id: string | null = null) => ({
  medication_name,
  dosage,
  medication_id,
});

describe('suggestStock', () => {
  const amox500 = stock('a500', 'Amoxicillin', '500 mg');
  const amox250 = stock('a250', 'Amoxicillin', '250mg');

  it('takes the item the doctor picked', () => {
    expect(suggestStock(rx('anything', '', 'a250'), [amox500, amox250])?.id).toBe('a250');
  });

  it('matches name and strength, and does not guess between two strengths', () => {
    expect(suggestStock(rx('Tab. Amoxicillin 500mg'), [amox250, amox500])?.id).toBe('a500');
    expect(suggestStock(rx('Amoxicillin', '0.5 g'), [amox250, amox500])?.id).toBe('a500');
    expect(suggestStock(rx('Amoxicillin'), [amox250, amox500])).toBeNull();
    expect(suggestStock(rx('Amoxicillin 250 mg'), [amox500])).toBeNull();
    expect(suggestStock(rx('Azithromycin 500 mg'), [amox500])).toBeNull();
  });

  it('finds a brand by its generic name', () => {
    const crocin = stock('c', 'Crocin', '500 mg', { generic_name: 'Paracetamol' });
    expect(suggestStock(rx('Paracetamol 500 mg'), [crocin])?.id).toBe('c');
  });

  it('gives the batch that expires first, and skips expired and empty ones', () => {
    const rows = [
      stock('late', 'Amoxicillin', '500 mg', { expiry_date: '2099-06-30' }),
      stock('soon', 'Amoxicillin', '500 mg', { expiry_date: '2098-01-31' }),
      stock('old', 'Amoxicillin', '500 mg', { expiry_date: '2020-01-31' }),
      stock('empty', 'Amoxicillin', '500 mg', { expiry_date: '2097-01-31', current_stock: 0 }),
    ];
    expect(suggestStock(rx('Amoxicillin 500 mg'), rows)?.id).toBe('soon');
    expect(suggestStock(rx('Amoxicillin 500 mg', '', 'empty'), rows)?.id).toBe('soon');
    expect(suggestStock(rx('Amoxicillin 500 mg'), [rows[2]])?.id).toBe('old');
  });
});

describe('matchDoubt', () => {
  it('names what does not fit', () => {
    const pcm = stock('p', 'Paracetamol', '500 mg');
    expect(matchDoubt(rx('Paracetamol 500 mg'), pcm)).toBeNull();
    expect(matchDoubt(rx('Paracetamol 650 mg'), pcm)).toBe('strength');
    expect(matchDoubt(rx('Tab PCM 500'), pcm)).toBe('name');
    expect(matchDoubt(rx('Paracetamol', '1000 mg'), pcm)).toBe('dose');
    expect(matchDoubt(rx('Augmentin 625 mg'), stock('g', 'Augmentin', '500mg/125mg'))).toBeNull();
    expect(matchDoubt(rx('Thyroxine 0.05 mg'), stock('t', 'Thyroxine', '50 mcg'))).toBeNull();
    expect(matchDoubt(rx('PCM syrup 250 mg'), stock('s', 'PCM', '250 mg/5 ml'))).toBeNull();
  });
});

describe('another product than the one prescribed', () => {
  const novamox = stock('n', 'Novamox', '500 mg', { generic_name: 'Amoxicillin' });
  const mox = stock('m', 'Mox', '500 mg', { generic_name: 'Amoxicillin' });
  const mox250 = stock('m2', 'Mox', '250 mg', { generic_name: 'Amoxicillin' });
  const all = [novamox, mox, mox250];

  it('is a substitute when the doctor named a brand, and not when the doctor named the generic', () => {
    expect(matchDoubt(rx('Novamox', '1 capsule', 'n'), mox, all)).toBe('substitute');
    expect(matchDoubt(rx('Amoxicillin 500 mg'), mox, all)).toBeNull();
  });

  it('compares the strength with the product the doctor picked', () => {
    expect(matchDoubt(rx('Mox', '1 capsule', 'm2'), mox, all)).toBe('strength');
  });
});

describe('substitutesFor', () => {
  it('offers the same generic and strength that is in stock, nothing else', () => {
    const novamox = stock('n', 'Novamox', '500 mg', {
      generic_name: 'Amoxicillin',
      current_stock: 0,
    });
    const mox = stock('m', 'Mox', '500 mg', { generic_name: 'Amoxicillin' });
    const all = [
      novamox,
      mox,
      stock('m2', 'Mox', '250 mg', { generic_name: 'Amoxicillin' }),
      stock('x', 'Azee', '500 mg', { generic_name: 'Azithromycin' }),
      stock('gone', 'Almox', '500 mg', { generic_name: 'Amoxicillin', current_stock: 0 }),
      stock('nil', 'Wymox', '', { generic_name: 'Amoxicillin' }),
    ];
    expect(substitutesFor(rx('Novamox 500 mg'), novamox, all)).toEqual([mox]);
    expect(substitutesFor(rx('Amoxicillin 500 mg'), null, all)).toEqual([mox]);
  });
});

describe('changeStock', () => {
  beforeEach(() => resetDb({ medications: [stock('p', 'Paracetamol', '500 mg') as never] }));

  it('never goes below zero', async () => {
    expect(await changeStock('p', { type: 'remove', quantity: 101 })).toEqual({
      ok: false,
      reason: 'only 100 left in stock',
    });
    expect(db.writes).toEqual([]);
  });

  it('does not overwrite a number that changed after it was read', async () => {
    row('medications', 'p').current_stock = 60;
    const set = await changeStock('p', { type: 'set', quantity: 120, seen: 100 });
    expect(set).toMatchObject({ ok: false, reason: expect.stringContaining('to 60') });
    expect(await changeStock('p', { type: 'add', quantity: 20 })).toEqual({
      ok: true,
      before: 60,
      after: 80,
    });
  });

  it('reports a change that the database did not let through', async () => {
    db.before = ({ operation }) => {
      if (operation === 'update') row('medications', 'p').current_stock += 1;
    };
    expect(await changeStock('p', { type: 'add', quantity: 1 })).toMatchObject({ ok: false });
  });
});

describe('small rules', () => {
  it('lets a medicine be used on its expiry date, by the local day', () => {
    const now = new Date(2026, 11, 28, 23, 30);
    expect(isExpired({ expiry_date: '2026-12-28' }, now)).toBe(false);
    expect(isExpired({ expiry_date: '2026-12-27' }, now)).toBe(true);
    expect(isExpired({ expiry_date: null }, now)).toBe(false);
  });

  it('asks for a second check by name or generic name', () => {
    expect(needsSecondCheck('Fortwin', 'Morphine sulphate')).toBe(true);
    expect(needsSecondCheck('Amoxicillin', null)).toBe(false);
  });

  it('does not read a question as a quantity', () => {
    const text = asFreeText('Given: 10 of 15 X is too much');
    expect(isGivenRecord(text)).toBe(false);
    expect(asFreeText(' Is this right? ')).toBe('Is this right?');
  });

  it('fills the first of two equal lines first, and survives odd names', () => {
    const items = [
      { id: 'a', medication_name: '5-FU [IV]; 500 mg', quantity: 2 },
      { id: 'b', medication_name: '5-FU [IV]; 500 mg', quantity: 4 },
      { id: 'c', medication_name: 'Other', quantity: null },
    ];
    const notes = '[Pharmacist, 28 Dec 2026 09:40] Given: 3 of 6 5-FU (IV), 500 mg [batch 1]';
    const progress = itemProgress({
      status: 'partially_dispensed',
      dispensed_at: null,
      notes,
      items,
    });
    expect([...progress.values()]).toMatchObject([
      { given: 2, remaining: 0 },
      { given: 1, remaining: 3 },
      { given: 0, remaining: null },
    ]);
  });
});
