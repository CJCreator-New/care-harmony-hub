import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import {
  useConsultations,
  useConsultation,
  useGetOrCreateConsultation,
  useUpdateConsultation,
} from '@/hooks/useConsultations';
import { schemaProblems } from '../support/schema';
import { mockSupabaseClient } from '../../src/test/mocks/supabase';
import { createMockAuthContext, mockProfile, mockHospital } from '../../src/test/mocks/auth';

vi.mock('@/integrations/supabase/client', async () => {
  const { mockSupabaseClient } = await import('../../src/test/mocks/supabase');
  return { supabase: mockSupabaseClient };
});

const mockUseAuth = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/AuthContext', () => ({ useAuth: mockUseAuth }));

vi.mock('@/hooks/useWorkflowOrchestrator', () => ({
  useWorkflowOrchestrator: () => ({ triggerWorkflow: vi.fn() }),
  WORKFLOW_EVENT_TYPES: {
    CONSULTATION_STARTED: 'consultation.started',
    CONSULTATION_COMPLETED: 'consultation.completed',
  },
}));

vi.mock('@/utils/rateLimitBackoff', () => ({
  executeWithRateLimitBackoff: vi.fn((fn: () => Promise<unknown>) => fn()),
}));

vi.mock('@/lib/queryColumns', () => ({
  CONSULTATION_COLUMNS: { detail: '*', detailWithoutHpi: '*' },
  PATIENT_COLUMNS: { detail: '*' },
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

const mockConsultation = {
  id: 'consult-1',
  hospital_id: mockHospital.id,
  patient_id: 'patient-1',
  doctor_id: mockProfile.id,
  status: 'patient_overview',
  current_step: 1,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

describe('useConsultations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue(createMockAuthContext());
  });

  it('returns loading state initially', () => {
    mockSupabaseClient.from.mockReturnValue({
      ...mockSupabaseClient.from(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
    });
    const { result } = renderHook(() => useConsultations(), { wrapper: createWrapper() });
    expect(result.current.isLoading).toBe(true);
  });

  it('fetches consultations scoped to hospital_id', async () => {
    const eqMock = vi.fn().mockReturnThis();
    mockSupabaseClient.from.mockReturnValue({
      ...mockSupabaseClient.from(),
      select: vi.fn().mockReturnThis(),
      eq: eqMock,
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [mockConsultation], error: null }),
    });

    const { result } = renderHook(() => useConsultations(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(eqMock).toHaveBeenCalledWith('hospital_id', mockHospital.id);
    expect(result.current.data).toHaveLength(1);
  });

  it('handles Supabase error gracefully', async () => {
    mockSupabaseClient.from.mockReturnValue({
      ...mockSupabaseClient.from(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi
        .fn()
        .mockResolvedValue({ data: null, error: { message: 'DB error', code: 'PGRST000' } }),
    });

    const { result } = renderHook(() => useConsultations(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it('returns empty array when no hospital_id', async () => {
    mockUseAuth.mockReturnValue(createMockAuthContext({ hospital: null }));
    const { result } = renderHook(() => useConsultations(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });
});

describe('useConsultation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue(createMockAuthContext());
  });

  it('fetches single consultation by id', async () => {
    mockSupabaseClient.from.mockReturnValue({
      ...mockSupabaseClient.from(),
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: mockConsultation, error: null }),
    });

    const { result } = renderHook(() => useConsultation('consult-1'), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject({ id: 'consult-1' });
  });

  it('is disabled when no consultationId', () => {
    const { result } = renderHook(() => useConsultation(undefined), { wrapper: createWrapper() });
    expect(result.current.fetchStatus).toBe('idle');
  });
});

/** Answers each table from `rows` and keeps every write. */
function liveTables(rows: Record<string, any>, failOn?: string) {
  const writes: { table: string; operation: 'insert' | 'update'; payload: any }[] = [];
  mockSupabaseClient.from.mockImplementation((table: string) => {
    let writing: any = null;
    const answer = () =>
      writing && failOn === `${table}.${writing.operation}`
        ? { data: null, error: { message: 'refused', code: '42501' } }
        : {
            data: writing ? { id: 'new', ...writing.payload } : (rows[table] ?? null),
            error: null,
          };
    const chain: any = {
      maybeSingle: async () => answer(),
      single: async () => answer(),
      then: (resolve: any) => Promise.resolve(answer()).then(resolve),
    };
    for (const step of ['select', 'eq', 'neq', 'in', 'gte', 'order', 'limit']) {
      chain[step] = () => chain;
    }
    for (const operation of ['insert', 'update'] as const) {
      chain[operation] = (payload: any) => {
        writing = { table, operation, payload };
        writes.push(writing);
        return chain;
      };
    }
    return chain;
  });
  return writes;
}
/** Without the audit trail, which every step also writes. */
const clinical = (writes: ReturnType<typeof liveTables>) =>
  writes.filter((write) => write.table !== 'activity_logs');
const problemsIn = (writes: ReturnType<typeof liveTables>) =>
  writes.flatMap((write) => schemaProblems(write.table, write.payload, write.operation));

describe('useGetOrCreateConsultation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue(
      createMockAuthContext({ primaryRole: 'doctor', roles: ['doctor'] })
    );
  });

  it("starts a note for the patient's visit, with its appointment, in live columns", async () => {
    const writes = liveTables({
      patient_queue: { id: 'queue-1', appointment_id: 'appointment-1' },
    });
    const { result } = renderHook(() => useGetOrCreateConsultation(), { wrapper: createWrapper() });
    await act(async () => void (await result.current.mutateAsync('patient-1')));

    expect(problemsIn(writes)).toEqual([]);
    expect(clinical(writes).map(({ table, operation }) => `${table}.${operation}`)).toEqual([
      'consultations.insert',
      'patient_queue.update',
    ]);
    expect(writes[0].payload).toMatchObject({
      hospital_id: mockHospital.id,
      doctor_id: mockProfile.id,
      appointment_id: 'appointment-1',
    });
  });

  it('opens the note that is already open', async () => {
    const writes = liveTables({ consultations: mockConsultation });
    const { result } = renderHook(() => useGetOrCreateConsultation(), { wrapper: createWrapper() });
    await act(async () => {
      expect(await result.current.mutateAsync('patient-1')).toMatchObject({ id: 'consult-1' });
    });
    expect(clinical(writes)).toEqual([]);
  });

  it('throws when not authenticated', async () => {
    mockUseAuth.mockReturnValue(createMockAuthContext({ hospital: null, profile: null }));
    const { result } = renderHook(() => useGetOrCreateConsultation(), { wrapper: createWrapper() });
    await act(async () => {
      await expect(result.current.mutateAsync('patient-1')).rejects.toThrow();
    });
  });
});

describe('useUpdateConsultation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue(
      createMockAuthContext({ primaryRole: 'doctor', roles: ['doctor'] })
    );
  });

  it('updates consultation by id', async () => {
    const updateMock = vi.fn().mockReturnThis();
    const eqMock = vi.fn().mockReturnThis();
    const selectMock = vi.fn().mockReturnThis();
    const singleMock = vi.fn().mockResolvedValue({ data: mockConsultation, error: null });

    mockSupabaseClient.from.mockReturnValue({
      ...mockSupabaseClient.from(),
      update: updateMock,
      eq: eqMock,
      select: selectMock,
      single: singleMock,
    });

    const { result } = renderHook(() => useUpdateConsultation(), { wrapper: createWrapper() });

    await act(async () => {
      await result.current.mutateAsync({ id: 'consult-1', status: 'completed' as any });
    });

    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed' }));
    expect(eqMock).toHaveBeenCalledWith('id', 'consult-1');
  });

  it('handles Supabase error on update', async () => {
    mockSupabaseClient.from.mockReturnValue({
      ...mockSupabaseClient.from(),
      update: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi
        .fn()
        .mockResolvedValue({ data: null, error: { message: 'Update failed', code: 'PGRST000' } }),
    });

    const { result } = renderHook(() => useUpdateConsultation(), { wrapper: createWrapper() });

    await act(async () => {
      await expect(result.current.mutateAsync({ id: 'consult-1' })).rejects.toBeDefined();
    });
  });

  it('writes a whole note in one request of live columns', async () => {
    const writes = liveTables({});
    const { result } = renderHook(() => useUpdateConsultation(), { wrapper: createWrapper() });
    await act(
      async () =>
        void (await result.current.mutateAsync({
          id: 'consult-1',
          physical_examination: { general: 'Alert' },
          symptoms: ['Cough'],
          diagnoses: [],
          final_diagnosis: [],
          prescriptions: [],
          lab_orders: [],
          referrals: [],
          follow_up_date: null,
          pharmacy_notified: true,
          current_step: 3,
          status: 'treatment_planning',
          completed_at: null,
        }))
    );
    expect(clinical(writes)).toHaveLength(1);
    expect(problemsIn(writes)).toEqual([]);
  });

  it('refuses a field that has no column, instead of dropping it in silence', async () => {
    const writes = liveTables({});
    const { result } = renderHook(() => useUpdateConsultation(), { wrapper: createWrapper() });
    await act(async () => {
      await expect(
        result.current.mutateAsync({ id: 'consult-1', soap_plan: 'Rest' } as any)
      ).rejects.toThrow('A note cannot hold: soap_plan');
    });
    expect(writes).toEqual([]);
  });
});
