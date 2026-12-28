/**
 * Finishing a visit against the live schema: what is written, in which order, and what
 * happens when part of it is refused.
 */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { format } from 'date-fns';
import { schemaProblems } from '../support/schema';

type Row = Record<string, any>;
interface Write {
  table: string;
  operation: 'insert' | 'update';
  payload: Row;
  filters: [string, string, unknown][];
}
const db = vi.hoisted(() => ({
  writes: [] as any[],
  rows: {} as Record<string, any[]>,
  refuse: new Set<string>(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const filters: [string, string, unknown][] = [];
      let write: Row | null = null;
      let saved: Row[] = [];
      const settle = () => {
        if (write && db.refuse.has(`${table}.${write.operation}`)) {
          return { data: null, error: { message: `${table} refused` } };
        }
        return { data: write ? saved : (db.rows[table] ?? []), error: null };
      };
      const one = async () => {
        const { data, error } = settle();
        return { data: data?.[0] ?? null, error };
      };
      const chain: any = { select: () => chain, single: one, maybeSingle: one };
      for (const name of ['eq', 'neq', 'in', 'gte', 'order', 'limit']) {
        chain[name] = (column: string, value: unknown) => {
          filters.push([name, column, value]);
          return chain;
        };
      }
      for (const operation of ['insert', 'update'] as const) {
        chain[operation] = (payload: Row | Row[]) => {
          write = { operation };
          saved = [payload].flat().map((row, index) => {
            db.writes.push({ table, operation, payload: row, filters });
            const kept = { id: `${table}-${(db.rows[table]?.length ?? 0) + index + 1}`, ...row };
            if (operation === 'insert' && !db.refuse.has(`${table}.insert`)) {
              (db.rows[table] ??= []).push(kept);
            }
            return kept;
          });
          return chain;
        };
      }
      chain.then = (done: any, failed: any) => Promise.resolve(settle()).then(done, failed);
      return chain;
    },
  },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    hospital: { id: 'hosp-1' },
    user: { id: 'user-1' },
    profile: { id: 'doctor-1', user_id: 'user-1', hospital_id: 'hosp-1' },
    primaryRole: 'doctor',
    roles: ['doctor'],
  }),
}));
const triggerWorkflow = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useWorkflowOrchestrator', async (original) => ({
  ...(await original<object>()),
  useWorkflowOrchestrator: () => ({ triggerWorkflow }),
}));
vi.mock('@/hooks/useClinicalMetrics', () => ({
  useClinicalMetrics: () => ({
    recordOperation: (_about: unknown, run: () => unknown) => run(),
    recordCustomEvent: vi.fn(),
  }),
}));
vi.mock('@/utils/dataProtection', async (original) => ({
  ...(await original<object>()),
  fieldEncryption: {
    encryptField: vi.fn(async (value: string) => ({ encrypted: btoa(value), keyVersion: 1 })),
  },
}));

import { Constants } from '@/integrations/supabase/types';
import { useFinishVisit } from '@/components/consultations/useFinishVisit';
import { useVisitDraft } from '@/components/consultations/useVisitDraft';

const consultation = (over: Row = {}) =>
  ({
    id: 'visit-1',
    hospital_id: 'hosp-1',
    patient_id: 'patient-1',
    doctor_id: 'doctor-1',
    appointment_id: 'appointment-1',
    current_step: 5,
    status: 'handoff',
    patient: { first_name: 'Asha', last_name: 'Rao' },
    diagnoses: [{ id: 'd', icd_code: 'J06.9', description: 'Common cold', type: 'primary' }],
    prescriptions: [
      {
        medication_name: 'Paracetamol 500 mg',
        medication_id: 'med-1',
        dosage: '1 tablet',
        frequency: 'Twice a day',
        duration: '5 days',
        instructions: '',
        quantity: 10,
      },
    ],
    lab_orders: [
      { test: 'CBC', priority: 'routine', notes: '', isSubmitted: true, labOrderId: 'lab-0' },
      { test: 'HbA1c', priority: 'stat', notes: '' },
    ],
    referrals: [{ specialty: 'Cardiology', reason: 'Murmur', urgency: 'routine' }],
    follow_up_date: '2027-01-10',
    ...over,
  }) as any;

const clearAndSign = vi.fn();
const orderSafety = { findings: [], clearAndSign } as any;

function open(record = consultation()) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(
    () => {
      const visit = useVisitDraft(record, true);
      return { visit, ...useFinishVisit({ consultation: record, visit, orderSafety }) };
    },
    { wrapper }
  );
}
const wrote = (table: string, operation = 'insert') =>
  (db.writes as Write[]).filter((w) => w.table === table && w.operation === operation);
const closed = () =>
  wrote('consultations', 'update').filter((w) => w.payload.status === 'completed');

beforeEach(() => {
  db.writes = [];
  db.rows = { lab_orders: [{ id: 'lab-0', test_name: 'CBC' }], consultations: [{ id: 'visit-1' }] };
  db.refuse = new Set();
  clearAndSign.mockReset().mockResolvedValue({ receiptId: 'r', overridesApplied: [] });
  triggerWorkflow.mockReset().mockResolvedValue({ told: 1 });
});

describe('finishing a visit', () => {
  it('writes only what the live database accepts', async () => {
    const { result } = open();
    await act(() => result.current.finish());

    const problems = (db.writes as Write[])
      .filter(({ table }) => table !== 'activity_logs')
      .flatMap((w) => schemaProblems(w.table, w.payload, w.operation));
    expect(problems).toEqual([]);
    expect(result.current.outcome).toMatchObject({ done: true, followUps: [] });
    const [lab] = wrote('lab_orders');
    expect(Constants.public.Enums.priority_level).toContain(lab.payload.priority);
    expect(wrote('prescription_items')[0].payload).toMatchObject({
      medication_id: 'med-1',
      quantity: 10,
    });
  });

  it('names a test and a medicine that were sent but are not in the note any more', async () => {
    db.rows.lab_orders.push({ id: 'lab-9', test_name: 'Lipid profile' });
    db.rows.prescriptions = [
      { id: 'rx-9', prescription_items: [{ medication_name: 'Ibuprofen 400 mg' }] },
    ];
    const { result } = open();
    await act(() => result.current.finish());
    expect(result.current.outcome).toMatchObject({
      done: true,
      followUps: [
        expect.stringContaining('The pharmacy also has Ibuprofen 400 mg'),
        expect.stringContaining('The laboratory also has Lipid profile'),
      ],
    });
  });

  it('orders a test once when it was already sent from the note', async () => {
    const { result } = open();
    await act(() => result.current.finish());
    expect(wrote('lab_orders').map((w) => w.payload.test_name)).toEqual(['HbA1c']);
  });

  it('sends the orders before it closes the note', async () => {
    const { result } = open();
    await act(() => result.current.finish());
    const order = (db.writes as Write[]).map((w) => `${w.table}.${w.payload.status ?? ''}`);
    expect(order.indexOf('consultations.completed')).toBeGreaterThan(
      order.lastIndexOf('prescription_items.')
    );
  });

  it('keeps the note open when the prescription is refused, and does not repeat the test', async () => {
    db.refuse.add('prescriptions.insert');
    const { result } = open();
    await act(() => result.current.finish());

    expect(closed()).toEqual([]);
    expect(result.current.outcome).toMatchObject({
      done: false,
      saved: ['Lab test: HbA1c'],
      notSaved: [{ what: 'Paracetamol 500 mg', why: 'prescriptions refused' }],
    });
    expect(result.current.visit.draft.prescriptions).toHaveLength(1);
    expect(wrote('patient_queue', 'update')).toEqual([]);

    db.refuse.clear();
    await act(() => result.current.finish());
    expect(result.current.outcome?.done).toBe(true);
    expect(wrote('lab_orders')).toHaveLength(1);
    expect(closed()).toHaveLength(1);
  });

  it('sends nothing when the safety check refuses the medicines', async () => {
    clearAndSign.mockRejectedValue(new Error('Penicillin allergy'));
    const { result } = open();
    await act(() => result.current.finish());
    expect(result.current.outcome).toMatchObject({
      done: false,
      notSaved: [{ why: 'Medicine safety check: Penicillin allergy' }],
    });
    expect(db.writes).toEqual([]);
  });

  it('sends the orders once on a double click', async () => {
    const { result } = open();
    await act(async () => {
      await Promise.all([result.current.finish(), result.current.finish()]);
    });
    expect(wrote('prescriptions')).toHaveLength(1);
  });

  it("closes this visit's appointment and no other", async () => {
    const { result } = open();
    await act(() => result.current.finish());
    expect(wrote('appointments', 'update')[0].filters).toContainEqual([
      'eq',
      'id',
      'appointment-1',
    ]);
  });

  it("without a linked appointment closes only today's", async () => {
    const { result } = open(consultation({ appointment_id: null }));
    await act(() => result.current.finish());
    expect(wrote('appointments', 'update')[0].filters).toContainEqual([
      'eq',
      'scheduled_date',
      format(new Date(), 'yyyy-MM-dd'),
    ]);
  });

  it('makes no invoice and no document: nobody typed a fee, and no file exists', async () => {
    const { result } = open();
    await act(() => result.current.finish());
    expect([...wrote('invoices'), ...wrote('documents')]).toEqual([]);
  });

  it('says what is left to do by hand', async () => {
    triggerWorkflow.mockResolvedValue({ told: 0 });
    db.refuse.add('patient_queue.update');
    const { result } = open();
    await act(() => result.current.finish());
    expect(result.current.outcome).toMatchObject({
      done: true,
      followUps: [
        'The queue still shows this patient. Close the entry there.',
        'The front desk was not told. Send the patient there for the bill.',
      ],
    });
  });
});
