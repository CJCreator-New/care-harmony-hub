/**
 * Pharmacist questions on the live schema. Changing a dose used to call a database function
 * that does not exist, and the doctor never saw the question at all.
 */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { schemaProblems } from '../support/schema';

const db = vi.hoisted(() => ({
  header: { status: 'pending_clarification', notes: 'Take care' as string | null } as Record<
    string,
    any
  >,
  refuse: {} as Record<string, boolean>,
  writes: [] as { table: string; operation: 'insert' | 'update'; payload: any; filters: any }[],
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      let write: any = null;
      const filters: Record<string, unknown> = {};
      const run = () => {
        if (!write) return { data: { ...db.header }, error: null };
        db.writes.push({ table, ...write, filters });
        // Row-level security refuses an update by changing no rows, without an error.
        if (db.refuse[table]) return { data: [], error: null };
        if (table === 'prescriptions') Object.assign(db.header, write.payload);
        return { data: [{ id: filters.id }], error: null };
      };
      const chain: any = {
        select: () => chain,
        neq: () => chain,
        eq: (column: string, value: unknown) => ((filters[column] = value), chain),
        update: (payload: any) => ((write = { operation: 'update', payload }), chain),
        insert: (payload: any) => ((write = { operation: 'insert', payload }), chain),
        maybeSingle: async () => run(),
        then: (done: any, failed: any) => Promise.resolve(run()).then(done, failed),
      };
      return chain;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1' },
    profile: { id: 'profile-1' },
    hospital: { id: 'hosp-1' },
  }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import {
  describeChange,
  useAnswerPharmacist,
} from '@/components/prescriptions/pharmacistQuestions';
import { parseThread } from '@/lib/clinical/prescriptionThread';

const item = {
  id: 'item-1',
  medication_id: null,
  medication_name: 'Amoxicillin',
  dosage: '500 mg',
  frequency: 'Three times a day',
  duration: '5 days',
  quantity: 15,
  instructions: null,
};
const halved = { ...item, dosage: '250 mg', instructions: '' };
const prescription = {
  id: 'rx-1',
  patient_id: 'patient-1',
  notes: null,
  updated_at: '',
  patient: null,
  items: [item],
};

function answer() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useAnswerPharmacist(), { wrapper });
  return (values: any) =>
    act(() =>
      result.current.mutateAsync({
        prescription,
        changes: [],
        text: '',
        status: 'pending',
        ...values,
      })
    );
}
const written = (table: string) => db.writes.filter((write) => write.table === table);

beforeEach(() => {
  db.header = {
    status: 'pending_clarification',
    notes: 'Take care\n[Pharmacist, 28 Dec 2026 09:40] Is 500 mg right?',
  };
  db.refuse = {};
  db.writes = [];
});

describe('answering the pharmacist', () => {
  it('changes the medicine, answers below the question and hands the prescription back', async () => {
    await answer()({ changes: [{ before: item, after: halved }], text: 'Kidney function is low' });

    expect(db.writes.map(({ table }) => table)).toEqual([
      'prescription_items',
      'prescriptions',
      'activity_logs',
      'task_assignments',
    ]);
    for (const { table, payload, operation } of db.writes) {
      expect(schemaProblems(table, payload, operation), table).toEqual([]);
    }
    expect(written('prescription_items')[0]).toMatchObject({
      payload: { dosage: '250 mg' },
      filters: { id: 'item-1' },
    });
    expect(db.header.status).toBe('pending');
    const thread = parseThread(db.header.notes);
    expect(thread.note).toBe('Take care');
    expect(thread.openQuestion).toBeNull();
    expect(thread.messages.map(({ role, text }) => [role, text])).toEqual([
      ['pharmacist', 'Is 500 mg right?'],
      ['doctor', 'Amoxicillin: dose from 500 mg to 250 mg. Kidney function is low'],
    ]);
    expect(written('activity_logs')[0].payload).toMatchObject({
      action_type: 'prescription_amended',
      old_values: [{ dosage: '500 mg' }],
      new_values: [{ dosage: '250 mg' }],
    });
  });

  it('copes with a medicine that had no dose', () => {
    expect(describeChange({ before: { ...item, dosage: null }, after: halved })).toBe(
      'Amoxicillin: dose 250 mg (nothing was written before)'
    );
  });

  it('sends words alone without touching the medicines', async () => {
    await answer()({ text: 'Yes, 500 mg is right' });
    expect(written('prescription_items')).toEqual([]);
    expect(db.header.status).toBe('pending');
  });

  it('leaves the question open when a change is refused, and says so', async () => {
    db.refuse.prescription_items = true;
    await expect(answer()({ changes: [{ before: item, after: halved }] })).rejects.toThrow(
      /Amoxicillin was not changed.*still waiting/
    );
    expect(written('prescriptions')).toEqual([]);
    expect(db.header.status).toBe('pending_clarification');
  });

  it('says which part is saved when the last step is refused', async () => {
    db.refuse.prescriptions = true;
    await expect(answer()({ changes: [{ before: item, after: halved }] })).rejects.toThrow(
      /not sent.*changed medicines are saved.*still waiting/
    );
    expect(written('activity_logs')).toEqual([]);
  });

  it('changes nothing once the pharmacy has moved on', async () => {
    db.header.status = 'dispensed';
    await expect(answer()({ text: 'Yes' })).rejects.toThrow(/Nothing was changed/);
    expect(db.writes).toEqual([]);
  });

  it('cancels with the reason written down', async () => {
    await answer()({ status: 'cancelled', text: 'Allergic to penicillin' });
    expect(db.header.status).toBe('cancelled');
    expect(db.header.notes).toMatch(
      /\[Doctor, .*\] Prescription cancelled\. Allergic to penicillin$/
    );
  });
});
