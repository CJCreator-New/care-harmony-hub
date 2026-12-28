import { describe, expect, it, vi } from 'vitest';
import {
  claimSentOrders,
  finishVisit,
  isSentLabOrder,
  isSentPrescription,
  type FinishSteps,
  type VisitOrders,
} from '@/components/consultations/finishVisit';

const orders = (): VisitOrders => ({
  prescriptions: [
    {
      medication_name: 'Amoxicillin 500 mg',
      dosage: '1 capsule',
      frequency: 'Three times a day',
      duration: '5 days',
      instructions: '',
    },
    {
      medication_name: 'Paracetamol 500 mg',
      dosage: '1 tablet',
      frequency: 'When needed',
      duration: '3 days',
      instructions: '',
    },
  ],
  lab_orders: [
    { test: 'CBC', priority: 'routine', notes: '', isSubmitted: true, labOrderId: 'lab-0' },
    { test: 'HbA1c', priority: 'urgent', notes: '' },
  ],
});

/** Steps that keep what they were given, like the database does. */
function world(
  fail: Partial<Record<'lab' | 'prescription' | 'close' | 'keep' | 'find', string>> = {}
) {
  const log: string[] = [];
  const db = {
    labOrders: [{ id: 'lab-0', test_name: 'CBC' }] as { id: string; test_name: string }[],
    prescriptions: [] as { id: string; medicines: string[] }[],
  };
  const stopIf = (name: keyof typeof fail) => {
    if (fail[name]) throw new Error(fail[name]);
  };
  const steps: FinishSteps = {
    findSent: vi.fn(async () => (stopIf('find'), structuredClone(db))),
    sendLabOrder: vi.fn(async (order) => {
      stopIf('lab');
      const id = `lab-${db.labOrders.length}`;
      db.labOrders.push({ id, test_name: order.test });
      log.push(`lab ${order.test}`);
      return id;
    }),
    sendPrescription: vi.fn(async (items) => {
      stopIf('prescription');
      const id = `rx-${db.prescriptions.length + 1}`;
      db.prescriptions.push({ id, medicines: items.map((item) => item.medication_name) });
      log.push('prescription');
      return id;
    }),
    keepOrders: vi.fn(async () => (stopIf('keep'), void log.push('keep'))),
    close: vi.fn(async () => (stopIf('close'), void log.push('close'))),
  };
  return { steps, db, log, fail };
}

describe('finishVisit', () => {
  it('sends the orders first and closes the note last', async () => {
    const { steps, log } = world();
    const result = await finishVisit(orders(), steps);

    expect(result.done).toBe(true);
    expect(log).toEqual(['lab HbA1c', 'prescription', 'close']);
  });

  it('does not order again a test that was sent from the note', async () => {
    const { steps, db } = world();
    await finishVisit(orders(), steps);

    expect(db.labOrders.map((order) => order.test_name)).toEqual(['CBC', 'HbA1c']);
  });

  it('keeps the note open when the prescription is refused, and says what was saved', async () => {
    const { steps, db } = world({ prescription: 'connection lost' });
    const result = await finishVisit(orders(), steps);

    expect(result).toMatchObject({
      done: false,
      saved: ['Lab test: HbA1c'],
      notSaved: [{ what: 'Amoxicillin 500 mg, Paracetamol 500 mg', why: 'connection lost' }],
    });
    expect(steps.close).not.toHaveBeenCalled();
    expect(steps.keepOrders).toHaveBeenCalledWith(result.orders);
    expect(result.orders.lab_orders.every(isSentLabOrder)).toBe(true);
    expect(db.prescriptions).toEqual([]);
  });

  it('sends only what is missing on the second try', async () => {
    const { steps, db, fail } = world({ prescription: 'connection lost' });
    const first = await finishVisit(orders(), steps);
    delete fail.prescription;
    const second = await finishVisit(first.orders, steps);

    expect(second.done).toBe(true);
    expect(db.labOrders).toHaveLength(2);
    expect(db.prescriptions).toHaveLength(1);
  });

  it('sends nothing twice when closing the note fails and the marks were lost too', async () => {
    const { steps, db, fail } = world({ close: 'connection lost', keep: 'connection lost' });
    const first = await finishVisit(orders(), steps);
    expect(first).toMatchObject({ done: false, notSaved: [{ what: 'The note is still open' }] });

    fail.close = undefined;
    // The page was reloaded: it knows nothing of the first try.
    const second = await finishVisit(orders(), steps);

    expect(second.done).toBe(true);
    expect(db.labOrders).toHaveLength(2);
    expect(db.prescriptions).toHaveLength(1);
    expect(second.orders.prescriptions.every(isSentPrescription)).toBe(true);
  });

  it('sends nothing when it cannot see what was sent before', async () => {
    const { steps, log } = world({ find: 'connection lost' });
    const result = await finishVisit(orders(), steps);

    expect(result.done).toBe(false);
    expect(log).toEqual([]);
  });

  it('closes a note without orders, and does not ask for sent ones', async () => {
    const { steps } = world({ find: 'must not be asked' });
    const result = await finishVisit({ prescriptions: [], lab_orders: [] }, steps);

    expect(result.done).toBe(true);
    expect(steps.findSent).not.toHaveBeenCalled();
  });
});

describe('claimSentOrders', () => {
  it('lets a second order of the same test through', () => {
    const { lab_orders } = claimSentOrders(
      {
        prescriptions: [],
        lab_orders: [
          { test: 'Troponin', priority: 'stat', notes: '', isSubmitted: true, labOrderId: 'lab-1' },
          { test: 'Troponin', priority: 'stat', notes: 'After 3 hours' },
        ],
      },
      { labOrders: [{ id: 'lab-1', test_name: 'Troponin' }], prescriptions: [] }
    );

    expect(isSentLabOrder(lab_orders[1])).toBe(false);
  });

  it('leaves a medicine alone that no saved prescription names', () => {
    const { prescriptions } = claimSentOrders(orders(), {
      labOrders: [],
      prescriptions: [{ id: 'rx-9', medicines: ['amoxicillin 500 MG'] }],
    });

    expect(prescriptions.map((item) => item.prescriptionId)).toEqual(['rx-9', undefined]);
  });
});
