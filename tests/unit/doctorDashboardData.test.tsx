/** What the doctor's dashboard reads and writes, against the live schema. */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { liveSchema, schemaProblems } from '../support/schema';

type Call = {
  table: string;
  write?: { operation: 'insert' | 'update'; payload: any };
  steps: any[][];
};
const db = vi.hoisted(() => ({
  answer: (_call: any): any => ({ data: [], count: 0, error: null }),
  calls: [] as any[],
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const call: Call = { table, steps: [] };
      db.calls.push(call);
      const chain: any = new Proxy(
        {},
        {
          get: (_target, step: string) => {
            if (step === 'then') {
              return (done: any, failed: any) =>
                Promise.resolve(db.answer(call)).then(done, failed);
            }
            return (...args: any[]) => {
              if (step === 'insert' || step === 'update') {
                call.write = { operation: step, payload: args[0] };
              } else call.steps.push([step, ...args]);
              return chain;
            };
          },
        }
      );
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
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import {
  notReviewed,
  resultText,
  useMarkReviewed,
  useMyResults,
} from '@/components/consultations/labResults';
import { readyForMe } from '@/components/consultations/readyPatients';
import { useDoctorStats } from '@/hooks/useDoctorStats';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);
const filtersOn = (call: Call) =>
  call.steps.filter(([step]) => !['select', 'limit'].includes(step)).map(([, column]) => column);

beforeEach(() => {
  db.calls = [];
  db.answer = () => ({ data: [], count: 0, error: null });
});

describe('results to review', () => {
  const result = (id: string, completed_at: string, is_critical = false) => ({
    id,
    completed_at,
    is_critical,
  });

  it('go away once marked, come back when corrected, and start with the critical ones', () => {
    const open = notReviewed(
      [
        result('new', '2026-12-28T10:00:00Z'),
        result('old', '2026-12-27T10:00:00Z'),
        result('critical', '2026-12-28T11:00:00Z', true),
        result('seen', '2026-12-28T09:00:00Z'),
        result('corrected', '2026-12-28T12:00:00Z'),
      ],
      [
        { entity_id: 'seen', created_at: '2026-12-28T09:30:00Z' },
        { entity_id: 'corrected', created_at: '2026-12-28T09:30:00Z' },
      ]
    );
    expect(open.map(({ id }) => id)).toEqual(['critical', 'old', 'new', 'corrected']);
  });

  it('asks only for finished tests this doctor ordered', async () => {
    const { result: hook } = renderHook(() => useMyResults(), { wrapper });
    await waitFor(() => expect(hook.current.data).toEqual({ total: 0, results: [] }));
    const orders = db.calls.find(({ table }) => table === 'lab_orders');
    expect(orders.steps).toContainEqual(['eq', 'ordered_by', 'profile-1']);
    expect(orders.steps).toContainEqual(['eq', 'status', 'completed']);
  });

  it('is an error, not an empty list, when the marks cannot be read', async () => {
    db.answer = ({ table }) =>
      table === 'activity_logs'
        ? { data: null, error: { message: 'no' } }
        : { data: [], error: null };
    const { result: hook } = renderHook(() => useMyResults(), { wrapper });
    await waitFor(() => expect(hook.current.isError).toBe(true));
  });

  it('are marked in the activity log, without touching the values', async () => {
    const { result: hook } = renderHook(() => useMarkReviewed(), { wrapper });
    await act(() =>
      hook.current.mutateAsync({ id: 'lab-1', patient_id: 'patient-1', test_name: 'CBC' } as any)
    );
    const writes = db.calls.filter(({ write }) => write);
    expect(writes.map(({ table }) => table)).toEqual(['activity_logs', 'task_assignments']);
    for (const { table, write } of writes) {
      expect(schemaProblems(table, write.payload, write.operation)).toEqual([]);
    }
    expect(writes[0].write.payload).toMatchObject({ entity_id: 'lab-1', user_id: 'user-1' });
  });

  it('show the laboratory text, or the values it entered', () => {
    expect(resultText({ result_notes: ' Normal ', results: null } as any)).toBe('Normal');
    expect(
      resultText({ result_notes: null, results: { rawValues: { Hb: '11', WBC: '' } } } as any)
    ).toBe('Hb: 11');
  });
});

describe('the figures', () => {
  it('count rows of real tables by columns that exist', async () => {
    db.answer = ({ table }) => ({
      count: { appointments: 4, consultations: 2, lab_orders: 1 }[table as string],
      error: null,
    });
    const { result: hook } = renderHook(() => useDoctorStats(), { wrapper });
    await waitFor(() =>
      expect(hook.current.data).toEqual({ appointmentsToday: 4, completedToday: 2, testsAtLab: 1 })
    );
    for (const call of db.calls) {
      const { columns } = liveSchema.tables.get(call.table)!;
      for (const column of filtersOn(call)) expect(columns, call.table).toContain(column);
    }
  });

  it('are unknown, not zero, when a count fails', async () => {
    db.answer = ({ table }) =>
      table === 'lab_orders'
        ? { count: null, error: { message: 'no' } }
        : { count: 3, error: null };
    const { result: hook } = renderHook(() => useDoctorStats(), { wrapper });
    await waitFor(() => expect(hook.current.isError).toBe(true));
    expect(hook.current.data).toBeUndefined();
  });
});

describe('patients ready for this doctor', () => {
  it('leaves out another doctor’s patients and follows the queue order', () => {
    const entry = (id: string, over: object = {}) =>
      ({
        id,
        patient_id: id,
        status: 'waiting',
        priority: 'normal',
        queue_number: 1,
        prep: [{ ready_for_doctor: true }],
        ...over,
      }) as any;
    const ready = readyForMe(
      [
        entry('second', { queue_number: 2 }),
        entry('first'),
        entry('urgent', { queue_number: 9, priority: 'urgent' }),
        entry('theirs', { assigned_to: 'profile-2' }),
        entry('unprepared', { prep: [] }),
        entry('current'),
      ],
      'profile-1',
      'current'
    );
    expect(ready.map(({ id }) => id)).toEqual(['urgent', 'first', 'second']);
  });
});
