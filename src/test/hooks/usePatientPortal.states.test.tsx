import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { usePatientAppointments, usePatientProfile } from '@/lib/hooks/patients/usePatientPortal';
import { NO_PATIENT_RECORD, SIGN_IN_ENDED } from '@/lib/hooks/patients/portalAccess';

type Answer = { data: unknown; error: unknown };
const rows = [{ id: 'visit-1', status: 'scheduled' }];
const getSession = vi.fn();
const answers: Record<string, () => Promise<Answer>> = {};
const asked: { table: string; filters: unknown[][] }[] = [];

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getSession: () => getSession() },
    from: (table: string) => {
      const call = { table, filters: [] as unknown[][] };
      asked.push(call);
      const query: Record<string, unknown> = {};
      for (const method of ['select', 'order', 'maybeSingle']) query[method] = () => query;
      query.eq = (...filter: unknown[]) => (call.filters.push(filter), query);
      query.then = (done: (value: Answer) => void, fail: (reason: unknown) => void) =>
        answers[table]().then(done, fail);
      return query;
    },
  },
}));

const run = <T,>(hook: () => T) => {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  return renderHook(hook, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};
const found = (data: unknown) => async () => ({ data, error: null });

describe('patient portal reads', () => {
  beforeEach(() => {
    asked.length = 0;
    getSession.mockResolvedValue({ data: { session: { user: { id: 'user-1' } } }, error: null });
    answers.patients = found({ id: 'patient-1', mrn: 'MRN-1' });
    answers.appointments = found(rows);
  });

  it('is loading, not empty, until the patient record is known', async () => {
    let finish: (value: Answer) => void = () => {};
    answers.patients = () => new Promise((resolve) => (finish = resolve));
    const { result } = run(() => usePatientAppointments());

    await waitFor(() => expect(asked).toHaveLength(1));
    expect(result.current.loading).toBe(true);

    await act(async () => finish({ data: { id: 'patient-1' }, error: null }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.appointments).toEqual(rows);
    expect(asked.at(-1)).toEqual({ table: 'appointments', filters: [['patient_id', 'patient-1']] });
  });

  it('reports a failed read, and a retry that succeeds clears it', async () => {
    const down = async () => ({ data: null, error: new Error('network down') });
    answers.patients = down;
    const { result } = run(() => usePatientAppointments());

    await waitFor(() => expect(result.current.error).toBe('network down'));
    expect(result.current.loading).toBe(false);

    answers.patients = found({ id: 'patient-1' });
    await act(async () => void (await result.current.refetch()));
    await waitFor(() => expect(result.current.appointments).toEqual(rows));
    expect(result.current.error).toBeNull();
  });

  it('says that there is no patient record, without asking again', async () => {
    answers.patients = found(null);
    const { result } = run(() => usePatientProfile());

    await waitFor(() => expect(result.current.error).toBe(NO_PATIENT_RECORD));
    expect(asked).toHaveLength(1);
  });

  it('tells an ended sign-in apart from one without a record', async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: null });
    const { result } = run(() => usePatientAppointments());

    await waitFor(() => expect(result.current.error).toBe(SIGN_IN_ENDED));
    expect(asked).toHaveLength(0);
  });

  it('treats a token the database refuses as an ended sign-in', async () => {
    answers.patients = async () => ({
      data: null,
      error: { code: 'PGRST301', message: 'JWT expired' },
    });
    const { result } = run(() => usePatientAppointments());

    await waitFor(() => expect(result.current.error).toBe(SIGN_IN_ENDED));
  });

  it('does not call a lost connection an ended sign-in', async () => {
    getSession.mockResolvedValue({
      data: { session: null },
      error: new AuthRetryableFetchError('Failed to fetch', 0),
    });
    const { result } = run(() => usePatientAppointments());

    await waitFor(() => expect(result.current.error).toBe('Failed to fetch'));
  });
});
