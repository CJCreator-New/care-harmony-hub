import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useCreatePatient,
  usePatient,
  usePatients,
  useSearchPatients,
  useUpdatePatient,
} from '@/lib/hooks/patients';
import { schemaProblems } from '../../../tests/support/schema';
import { createMockAuthContext, mockHospital } from '../mocks/auth';

const db = await vi.hoisted(async () =>
  (await import('../frontdesk/recordingSupabase')).recordingSupabase()
);
const auth = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: auth }));

const row = {
  id: 'patient-1',
  hospital_id: mockHospital.id,
  mrn: 'MRN-001',
  first_name: 'Lakshmi',
  last_name: 'Devi',
  date_of_birth: '1964-05-02',
  gender: 'female',
  phone: '98400 12345',
  email: null,
  allergies: ['Penicillin'],
  is_active: true,
  updated_at: '2026-01-01T00:00:00Z',
};

/** One client per hook, so that nothing leaks between tests. */
const hookWrapper = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
};

beforeEach(() => {
  db.reset();
  auth.mockReturnValue(createMockAuthContext({ primaryRole: 'receptionist' }));
});

/** The live table has no `encryption_metadata`: naming it in a select fails the whole read. */
const namesMissingColumn = (columns?: string) => /encryption_metadata/.test(columns ?? '');

describe('reading patients', () => {
  it('never names a column that the live table does not have', async () => {
    db.respond((call) =>
      namesMissingColumn(call.columns) ? { error: new Error('42703') } : { data: [row], count: 1 }
    );
    const { result } = renderHook(() => usePatients({ page: 1, limit: 50 }), {
      wrapper: hookWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.patients).toEqual([row]);
    expect(result.current.data?.total).toBe(1);
    expect(db.calls.some((call) => namesMissingColumn(call.columns))).toBe(false);
  });

  it('reports a failed read instead of an empty list', async () => {
    db.respond(() => ({ error: new Error('offline') }));
    const { result } = renderHook(() => usePatients(), { wrapper: hookWrapper() });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it('never shows the storage token of an old encrypted row', async () => {
    db.respond(() => ({ data: { ...row, phone: '__ENCRYPTED__v1' } }));
    const { result } = renderHook(() => usePatient('patient-1'), { wrapper: hookWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.phone).toBe('[Encrypted]');
    expect(result.current.data?.allergies).toEqual(['Penicillin']);
  });
});

describe('searching patients', () => {
  const orFilters = () =>
    db
      .find('patients', 'select')[0]
      .filters.filter(([method]) => method === 'or')
      .map(([, value]) => String(value));

  it('finds a full name, one word at a time', async () => {
    db.respond(() => ({ data: [row] }));
    const { result } = renderHook(() => useSearchPatients('Lakshmi Devi'), {
      wrapper: hookWrapper(),
    });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(orFilters()).toHaveLength(2);
    expect(orFilters()[0]).toContain('first_name.ilike.%Lakshmi%');
    expect(orFilters()[1]).toContain('last_name.ilike.%Devi%');
  });

  it.each(['9840012345', '+91 98400 12345', '12345'])(
    'finds a phone number however it was typed or saved: %s',
    async (typed) => {
      db.respond(() => ({
        data: [row, { ...row, id: 'other', mrn: 'MRN-2', phone: '91234 98765' }],
      }));
      const { result } = renderHook(() => useSearchPatients(typed), { wrapper: hookWrapper() });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(result.current.data?.map((patient) => patient.id)).toEqual(['patient-1']);
    }
  );

  it('keeps an MRN match when the search is digits only', async () => {
    db.respond(() => ({ data: [{ ...row, mrn: 'MRN-2610418', phone: null }] }));
    const { result } = renderHook(() => useSearchPatients('2610418'), { wrapper: hookWrapper() });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
  });

  it('waits for two characters', () => {
    const { result } = renderHook(() => useSearchPatients('L'), { wrapper: hookWrapper() });
    expect(result.current.fetchStatus).toBe('idle');
  });
});

describe('writing patients', () => {
  const saveNew = async (
    patient: Parameters<ReturnType<typeof useCreatePatient>['mutateAsync']>[0]
  ) => {
    db.respondRpc(() => ({ data: 'MRN-002' }));
    db.respond((call) =>
      call.operation === 'insert' ? { data: { ...row, ...call.payload } } : undefined
    );
    const { result } = renderHook(() => useCreatePatient(), { wrapper: hookWrapper() });
    await act(async () => void (await result.current.mutateAsync(patient)));
    return db.find('patients', 'insert')[0].payload!;
  };

  it('saves what was entered, in the shape the live table takes', async () => {
    const payload = await saveNew({
      first_name: 'Raju',
      date_of_birth: '1985-07-01',
      gender: 'male',
      phone: '98400 12345',
      allergies: ['Penicillin'],
    });
    expect(schemaProblems('patients', payload)).toEqual([]);
    expect(payload).toMatchObject({
      last_name: '',
      date_of_birth: '1985-07-01',
      phone: '98400 12345',
      allergies: ['Penicillin'],
      mrn: 'MRN-002',
    });
    expect(JSON.stringify(payload)).not.toContain('__ENCRYPTED__');
  });

  it('writes the registration to the activity log', async () => {
    await saveNew({ first_name: 'Raju', date_of_birth: '1985-07-01', gender: 'male' });
    expect(db.find('activity_logs', 'insert')[0].payload).toMatchObject({
      action_type: 'patient_create',
      entity_id: 'patient-1',
    });
  });

  it('updates only the fields that were edited', async () => {
    db.respond((call) =>
      call.operation === 'update' ? { data: { ...row, phone: '90000 11111' } } : { data: row }
    );
    const { result } = renderHook(() => useUpdatePatient(), { wrapper: hookWrapper() });
    await act(
      async () =>
        void (await result.current.mutateAsync({
          id: 'patient-1',
          phone: '90000 11111',
          updated_at: row.updated_at,
        }))
    );
    const [update] = db.find('patients', 'update');
    expect(schemaProblems('patients', update.payload!, 'update')).toEqual([]);
    expect(Object.keys(update.payload!).sort()).toEqual(['phone', 'updated_at']);
    expect(update.filters).toContainEqual(['eq', 'updated_at', row.updated_at]);
  });

  it('says so when someone else changed the record first', async () => {
    db.respond(() => ({ data: null }));
    const { result } = renderHook(() => useUpdatePatient(), { wrapper: hookWrapper() });
    await act(async () => {
      await expect(
        result.current.mutateAsync({ id: 'patient-1', phone: '1', updated_at: row.updated_at })
      ).rejects.toThrow(/changed by someone else/i);
    });
  });
});
