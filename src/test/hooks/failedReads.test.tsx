import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAdminStats, useDepartmentPerformance } from '@/hooks/useAdminStats';
import { useMonthlyTrends, useReportStats } from '@/hooks/useReports';
import { useWorkflowMetrics } from '@/hooks/useWorkflowMetrics';

const state = vi.hoisted(() => ({
  failing: '',
  rpcFails: false,
  /** Which use of the matching read fails: 1 is the first. */
  failFrom: 1,
  seen: 0,
  rows: {} as Record<string, unknown[]>,
}));
const failure = { message: 'permission denied', code: '42501' };

vi.mock('@/contexts/AuthContext', () => {
  const hospital = { id: 'hospital-1' };
  return { useAuth: () => ({ hospital }) };
});
vi.mock('@/utils/sanitize', () => ({ devLog: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => {
  // `failing` is "table" or "table:selected columns".
  const from = (table: string) => {
    let columns = '';
    const query: Record<string, unknown> = {
      select: (value: string) => {
        columns = value;
        return query;
      },
      then: (resolve: (value: unknown) => void) => {
        const read = `${table}:${columns}`;
        const fails = [table, read].includes(state.failing) && ++state.seen >= state.failFrom;
        resolve(
          fails
            ? { data: null, count: null, error: failure }
            : { data: state.rows[read] ?? [], count: 4, error: null }
        );
      },
    };
    for (const method of ['eq', 'gte', 'lte', 'order', 'limit']) query[method] = () => query;
    return query;
  };
  const channel = { on: () => channel, subscribe: () => channel, unsubscribe: () => {} };
  return {
    supabase: {
      from,
      channel: () => channel,
      rpc: async () =>
        state.rpcFails
          ? { data: null, error: failure }
          : { data: { bedOccupancy: 70 }, error: null },
    },
  };
});

const run = <T,>(hook: () => T) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(hook, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

beforeEach(() => {
  Object.assign(state, { failing: '', rpcFails: false, failFrom: 1, seen: 0, rows: {} });
});

describe('a failed read is an error, not 0', () => {
  it.each([
    'patients',
    'appointments:id, status',
    'appointments:scheduled_date',
    'patient_queue',
    'lab_orders',
    'profiles',
    'user_roles',
    'invoices:paid_amount',
    'invoices:id, total, paid_amount',
  ])('useAdminStats: %s', async (read) => {
    state.failing = read;
    const { result } = run(() => useAdminStats());
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it.each(['consultations:id', 'prescriptions:id', 'invoices:paid_amount', 'appointments:id'])(
    'useReportStats: %s',
    async (read) => {
      state.failing = read;
      const { result } = run(() => useReportStats());
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.data).toBeUndefined();
    }
  );

  it.each(['appointments:id', 'consultations:id', 'appointments:patient_id'])(
    'useMonthlyTrends: %s',
    async (read) => {
      state.failing = read;
      const { result } = run(() => useMonthlyTrends());
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.data).toBeUndefined();
    }
  );
});

describe('reads that depend on an earlier read', () => {
  it('useAdminStats: the appointments of the latest scheduled day', async () => {
    // Today has no appointments, so the hook reads the latest day with the same columns.
    state.rows = { 'appointments:scheduled_date': [{ scheduled_date: '2020-01-06' }] };
    state.failing = 'appointments:id, status';
    state.failFrom = 2;
    const { result } = run(() => useAdminStats());
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it('useDepartmentPerformance: the queue', async () => {
    state.rows = { 'departments:id, name': [{ id: 'department-1', name: 'Cardiology' }] };
    state.failing = 'patient_queue';
    const { result } = run(() => useDepartmentPerformance());
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it.each([
    ['consultations:completed_at', 1],
    ['patient_queue', 1],
    ['consultations:created_at, started_at, patient_id', 1],
    ['consultations:started_at, completed_at', 1],
    ['lab_orders', 1],
    ['prescriptions', 1],
    ['consultations:*', 1],
    ['appointments:*', 1],
    ['appointments:*', 2],
  ])('useWorkflowMetrics: %s, use %i', async (read, use) => {
    state.failing = read;
    state.failFrom = use;
    const { result } = run(() => useWorkflowMetrics());
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });
});

describe('reads that succeed', () => {
  it('returns the averages and the department figures', async () => {
    state.rows = {
      'departments:id, name': [{ id: 'department-1', name: 'Cardiology' }],
      'patient_queue:check_in_time, service_start_time, patient_id': [
        { check_in_time: '2026-03-16T09:00:00Z', service_start_time: '2026-03-16T09:12:00Z' },
      ],
    };
    const workflow = run(() => useWorkflowMetrics());
    const departments = run(() => useDepartmentPerformance());
    await waitFor(() => expect(workflow.result.current.data?.checkInToNurse).toBe(12));
    expect(workflow.result.current.data?.noShowRate).toBe(100);
    expect(workflow.result.current.data?.timedRecords).toEqual({
      checkInToNurse: 1,
      nurseToDoctor: 0,
      consultationDuration: 0,
      labTurnaround: 0,
      prescriptionFill: 0,
    });
    await waitFor(() =>
      expect(departments.result.current.data?.[0]).toMatchObject({
        department: 'Cardiology',
        patientsToday: 0,
      })
    );
  });

  it('returns the counts from all three hooks', async () => {
    const admin = run(() => useAdminStats());
    const report = run(() => useReportStats());
    const trends = run(() => useMonthlyTrends());
    await waitFor(() => expect(admin.result.current.data?.totalPatients).toBe(4));
    expect(admin.result.current.data?.bedOccupancy).toBe(70);
    await waitFor(() => expect(report.result.current.data?.month.consultations).toBe(4));
    await waitFor(() => expect(trends.result.current.data).toHaveLength(6));
  });

  it('keeps the live figures when only the optional get_dashboard_stats call fails', async () => {
    state.rpcFails = true;
    const { result } = run(() => useAdminStats());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.totalPatients).toBe(4);
    expect(result.current.data?.bedOccupancy).toBe(0);
  });
});
