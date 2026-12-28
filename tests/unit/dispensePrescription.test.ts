/**
 * Giving medicines out (ADR-0004). Before: any prescription that was not "pending" could be
 * dispensed, also twice; stock went down before the prescription was saved and its errors were
 * ignored; the doctor's notes were replaced; the quantity given was stored nowhere.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('./pharmacyDb')).supabase,
}));

import { db, refusedWrites, resetDb, row } from './pharmacyDb';
import {
  canAsk,
  canDispense,
  dispensePrescription,
  itemProgress,
  type DispenseLine,
} from '@/modules/prescription-dispensing';

const pharmacist = { profileId: 'profile-1', userId: 'user-1', hospitalId: 'hosp-1' };
const doctorNote = 'After food.\n[Doctor, 28 Dec 2026 09:00] Yes, 500 mg is right.';

const items = [
  { id: 'item-1', prescription_id: 'rx-1', medication_name: 'Amoxicillin 500 mg', quantity: 15 },
  { id: 'item-2', prescription_id: 'rx-1', medication_name: 'Paracetamol 500 mg', quantity: 6 },
];
const medicine = (id: string, name: string, current_stock: number, more = {}) => ({
  id,
  hospital_id: 'hosp-1',
  name,
  generic_name: name,
  strength: '500 mg',
  form: 'tablet',
  unit: 'tablets',
  current_stock,
  minimum_stock: 10,
  expiry_date: '2099-01-31',
  batch_number: `B-${id}`,
  is_active: true,
  ...more,
});

function start(prescription: Record<string, unknown> = {}, stock: Record<string, unknown>[] = []) {
  resetDb({
    prescriptions: [
      {
        id: 'rx-1',
        hospital_id: 'hosp-1',
        status: 'verified',
        version: 3,
        notes: doctorNote,
        dispensed_by: null,
        dispensed_at: null,
        items,
        ...prescription,
      },
    ],
    prescription_items: items,
    medications: stock.length
      ? (stock as never)
      : [medicine('med-1', 'Amoxicillin', 40), medicine('med-2', 'Paracetamol', 20)],
    activity_logs: [],
  });
}

const from = (medicationId: string, label = 'Amoxicillin 500 mg'): DispenseLine['source'] => ({
  kind: 'stock',
  medicationId,
  label,
  batch: `B-${medicationId}`,
  expiry: '2099-01-31',
});
const both = (first = 15, second = 6): DispenseLine[] => [
  { itemId: 'item-1', quantity: first, source: from('med-1') },
  { itemId: 'item-2', quantity: second, source: from('med-2', 'Paracetamol 500 mg') },
];
const dispense = (lines = both(), more = {}) =>
  dispensePrescription(
    {
      prescriptionId: 'rx-1',
      seenVersion: row('prescriptions', 'rx-1').version,
      lines,
      ...more,
    },
    pharmacist
  );
const stockOf = (id: string) => row('medications', id).current_stock;
const progress = () => {
  const { status, notes, dispensed_at } = row('prescriptions', 'rx-1');
  return itemProgress({ status, notes, dispensed_at, items });
};

beforeEach(() => start());

describe('which prescriptions can be dispensed', () => {
  it.each(['pending', 'pending_clarification', 'dispensed', 'cancelled'])(
    'refuses one that is %s, whatever the screen showed, and writes nothing',
    async (status) => {
      start({ status });
      await expect(dispense()).rejects.toThrow('Nothing was given or changed');
      expect(db.writes).toEqual([]);
      expect(canDispense(status)).toBe(false);
    }
  );

  it('refuses when the status changes between the read and the update', async () => {
    db.before = ({ table, operation }) => {
      if (table === 'prescriptions' && operation === 'update')
        row('prescriptions', 'rx-1').status = 'pending_clarification';
    };
    await expect(dispense()).rejects.toThrow('Someone else changed this prescription');
    expect(stockOf('med-1')).toBe(40);
    expect(row('prescriptions', 'rx-1').status).toBe('pending_clarification');
  });

  it('gives a second person nothing: two presses at the same time dispense once', async () => {
    const [first, second] = await Promise.allSettled([dispense(), dispense()]);
    expect([first.status, second.status].sort()).toEqual(['fulfilled', 'rejected']);
    expect(stockOf('med-1')).toBe(25);
  });

  it('refuses when the prescription is newer than the one on the screen', async () => {
    await expect(dispense(both(), { seenVersion: 2 })).rejects.toThrow('Open it again');
    expect(db.writes).toEqual([]);
  });

  it('can still ask the prescriber about the rest', () => {
    expect(['pending', 'verified', 'partially_dispensed'].every(canAsk)).toBe(true);
    expect(canAsk('dispensed')).toBe(false);
  });
});

describe('what is saved', () => {
  it('claims the prescription first, then takes the stock, and keeps every note', async () => {
    const result = await dispense(both(), { note: 'Shown how to take it' });

    expect(result).toMatchObject({ status: 'dispensed', isComplete: true, warnings: [] });
    expect(db.writes.map(({ table }) => table)).toEqual([
      'prescriptions',
      'medications',
      'medications',
      'prescription_items',
      'activity_logs',
    ]);
    expect(refusedWrites()).toEqual([]);

    const saved = row('prescriptions', 'rx-1');
    expect(saved).toMatchObject({ status: 'dispensed', version: 4, dispensed_by: 'profile-1' });
    expect(saved.notes.startsWith(doctorNote)).toBe(true);
    expect(saved.notes).toMatch(
      /\[Pharmacist, .*\] Given: 15 of 15 Amoxicillin 500 mg \[batch B-med-1, expires 31 Jan 2099\]; 6 of 6 Paracetamol 500 mg \[batch B-med-2, expires 31 Jan 2099\]\n\[Pharmacist, .*\] Shown how to take it$/
    );
    expect(stockOf('med-1')).toBe(25);
    expect(stockOf('med-2')).toBe(14);
    expect(db.tables.prescription_items.every((item) => item.is_dispensed)).toBe(true);
    expect(db.tables.activity_logs[0]).toMatchObject({
      user_id: 'user-1',
      action_type: 'PRESCRIPTION_DISPENSED',
    });
  });

  it('knows the rest after a reload, and refuses more than that', async () => {
    const first = await dispense(both(10, 6), { reason: 'Only 10 today' });
    expect(first.status).toBe('partially_dispensed');
    expect(progress().get('item-1')).toMatchObject({ given: 10, remaining: 5 });
    expect(progress().get('item-2')).toMatchObject({ given: 6, remaining: 0 });

    await expect(dispense([both(6)[0]])).rejects.toThrow('Only 5 of Amoxicillin 500 mg');
    const second = await dispense([both(5)[0]]);
    expect(second.status).toBe('dispensed');
    expect(stockOf('med-1')).toBe(25);
  });

  it('says so when the medicines were not ticked off: a refused update returns no row', async () => {
    db.tables.prescription_items = [];
    expect((await dispense()).warnings).toEqual([
      'The medicines were not ticked off on the discharge list.',
    ]);
  });

  it('closes the rest when it will not be given', async () => {
    await dispense(both(10, 6));
    const closed = await dispense([], { isRestClosed: true, reason: 'Bought elsewhere' });
    expect(closed.status).toBe('dispensed');
    expect(row('prescriptions', 'rx-1').notes).toContain('Reason: Bought elsewhere');
    expect(progress().get('item-1')).toMatchObject({ given: 10, remaining: 5 });
  });

  it('leaves our stock alone when somebody else supplied the medicine', async () => {
    await dispense([
      { itemId: 'item-1', quantity: 15, source: { kind: 'outside', from: 'City Pharmacy, B7' } },
    ]);
    expect(stockOf('med-1')).toBe(40);
    expect(row('prescriptions', 'rx-1').notes).toContain(
      'Given: 15 of 15 Amoxicillin 500 mg [not from our stock: City Pharmacy, B7]'
    );
  });

  it('does not invent what was given before quantities were recorded', async () => {
    // Given out, asked about, answered and approved again: still nobody knows how many.
    start({ status: 'verified', dispensed_at: '2026-12-01T09:00:00Z' });
    expect(progress().get('item-1')?.given).toBeNull();
    start({ status: 'partially_dispensed' });
    expect(progress().get('item-1')).toMatchObject({ given: null, remaining: null });

    await dispense([
      { ...both(5)[0], givenBefore: 10 },
      { ...both(0, 0)[1], givenBefore: 6 },
    ]);
    expect(row('prescriptions', 'rx-1').status).toBe('dispensed');
    expect(progress().get('item-1')).toMatchObject({ given: 15, remaining: 0 });
  });
});

describe('stock', () => {
  it('refuses more than there is, and an expired batch, before anything is written', async () => {
    start({}, [medicine('med-1', 'Amoxicillin', 4), medicine('med-2', 'Paracetamol', 20)]);
    await expect(dispense()).rejects.toThrow('Only 4 of Amoxicillin are in stock');
    start({}, [
      medicine('med-1', 'Amoxicillin', 40, { expiry_date: '2020-01-31' }),
      medicine('med-2', 'Paracetamol', 20),
    ]);
    await expect(dispense()).rejects.toThrow('Amoxicillin has expired');
    expect(db.writes).toEqual([]);
  });

  it('keeps a colleague’s change that happened in between', async () => {
    db.before = ({ table, operation, nth }) => {
      if (table === 'medications' && operation === 'update' && nth === 1)
        row('medications', 'med-1').current_stock = 30;
    };
    await dispense();
    expect(stockOf('med-1')).toBe(15);
  });

  it('stops at the first failure and corrects the prescription to what was really given', async () => {
    db.before = ({ table, operation, nth }) => {
      if (table === 'medications' && operation === 'update' && nth === 2)
        return { message: 'permission denied' };
    };
    const result = await dispense();

    expect(result.isComplete).toBe(false);
    expect(result.lines).toMatchObject([
      { name: 'Amoxicillin 500 mg', state: 'given' },
      {
        name: 'Paracetamol 500 mg',
        state: 'not_given',
        reason: 'the stock could not be changed',
      },
    ]);
    expect(row('prescriptions', 'rx-1')).toMatchObject({
      status: 'partially_dispensed',
      version: 5,
    });
    expect(progress().get('item-1')?.remaining).toBe(0);
    expect(progress().get('item-2')?.remaining).toBe(6);
    expect(row('prescription_items', 'item-2').is_dispensed).toBeUndefined();
    expect(refusedWrites()).toEqual([]);
  });

  it('puts the prescription back when nothing could be taken from stock', async () => {
    db.before = ({ table, operation }) => {
      if (table === 'medications' && operation === 'update') return { message: 'offline' };
    };
    const result = await dispense();
    expect(result.status).toBe('verified');
    expect(row('prescriptions', 'rx-1')).toMatchObject({ status: 'verified', dispensed_at: null });
    expect(progress().get('item-1')?.remaining).toBe(15);
  });

  it('says so when the prescription could not be corrected either', async () => {
    db.before = ({ table, operation, nth }) => {
      if (table === 'medications' && operation === 'update') return { message: 'offline' };
      if (table === 'prescriptions' && operation === 'update' && nth === 2)
        return { message: 'offline' };
    };
    const result = await dispense();
    expect(result.lines.map(({ state }) => state)).toEqual(['record_wrong', 'record_wrong']);
  });
});
