import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, describe, it, expect, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.client;
  },
}));
const mockUseAuth = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/AuthContext', () => ({ useAuth: mockUseAuth }));
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));

const trigger = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useWorkflowOrchestrator', async (original) => ({
  ...(await original<typeof import('@/hooks/useWorkflowOrchestrator')>()),
  useWorkflowOrchestrator: () => ({ triggerWorkflow: trigger }),
}));

import {
  useQueue,
  useActiveQueue,
  useAddToQueue,
  useCallNextPatient,
  useClaimQueuePatient,
  useCompleteService,
  useRouteQueuePatient,
  useUpdateQueueEntry,
} from '@/hooks/useQueue';
import { createMockAuthContext, mockProfile, mockHospital } from '../mocks/auth';
import { recordingSupabase, type Call, type Reply } from '../nurse/recordingSupabase';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider
    client={
      new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      })
    }
  >
    {children}
  </QueryClientProvider>
);

const row = (over: Record<string, unknown> = {}) => ({
  id: 'queue-1',
  hospital_id: mockHospital.id,
  patient_id: 'patient-1',
  appointment_id: null,
  queue_number: 1,
  priority: 'normal',
  status: 'waiting',
  ...over,
});

let fake: ReturnType<typeof recordingSupabase>;
const start = (reply?: (call: Call) => Reply | undefined) => {
  fake = recordingSupabase(reply);
  db.client = fake.client;
};

const mutate = async <V,>(hook: () => { mutateAsync: (v: V) => Promise<unknown> }, value: V) => {
  const { result } = renderHook(hook, { wrapper });
  await act(async () => {
    await result.current.mutateAsync(value).catch(() => undefined);
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAuth.mockReturnValue(createMockAuthContext({ primaryRole: 'doctor' }));
  trigger.mockResolvedValue({ told: 1 });
  start();
});

describe('useQueue', () => {
  it('asks for nothing without a hospital', () => {
    mockUseAuth.mockReturnValue(createMockAuthContext({ hospital: null }));
    renderHook(() => useQueue(), { wrapper });
    expect(fake.calls).toEqual([]);
  });

  it('puts an emergency bypass first without asking the database to sort on it', async () => {
    start(() => ({
      data: [
        row({ id: 'a', queue_number: 1, priority: 'urgent' }),
        row({ id: 'b', queue_number: 9, emergency_bypass: true }),
      ],
    }));
    const { result } = renderHook(() => useQueue(), { wrapper });
    await waitFor(() => expect(result.current.data?.map((e) => e.id)).toEqual(['b', 'a']));
    expect(JSON.stringify(fake.calls[0].filters)).not.toContain('"order","emergency_bypass"');
  });

  it('shows a failed read as failed, not as an empty queue', async () => {
    start(() => ({ error: { message: 'offline' } }));
    const { result } = renderHook(() => useQueue(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it('the active queue leaves out finished visits', async () => {
    renderHook(() => useActiveQueue(), { wrapper });
    await waitFor(() => expect(fake.calls).toHaveLength(1));
    expect(fake.calls[0].filters).toContainEqual([
      'in',
      'status',
      ['waiting', 'called', 'in_prep', 'in_service'],
    ]);
  });
});

describe('useAddToQueue', () => {
  it('does not queue a patient twice', async () => {
    start(() => ({ data: row() }));
    await mutate(() => useAddToQueue(), { patientId: 'patient-1' });
    expect(fake.written('patient_queue')).toEqual([]);
    expect(toast.info).toHaveBeenCalledWith('Patient already in queue - #1');
  });

  it('does not guess when it cannot check for an earlier entry', async () => {
    start(() => ({ error: { message: 'offline' } }));
    await mutate(() => useAddToQueue(), { patientId: 'patient-1' });
    expect(fake.written('patient_queue')).toEqual([]);
    expect(toast.error).toHaveBeenCalled();
  });

  it('takes the next token and writes live columns only', async () => {
    start((call) => {
      if (call.operation === 'rpc') return { data: 2 };
      if (call.table === 'patient_queue' && call.operation === 'insert')
        return { data: row({ queue_number: 2 }) };
      return undefined;
    });
    await mutate(() => useAddToQueue(), { patientId: 'patient-1', priority: 'high' as const });
    expect(fake.written('patient_queue')).toMatchObject([
      { hospital_id: mockHospital.id, status: 'waiting', priority: 'high', queue_number: 2 },
    ]);
    expect(fake.written('activity_logs')).toHaveLength(1);
    expect(fake.refusedWrites()).toEqual([]);
  });
});

describe('changing a queue entry', () => {
  it('updates by id', async () => {
    start(() => ({ data: row() }));
    await mutate(() => useUpdateQueueEntry(), { id: 'queue-1', status: 'called' as const });
    expect(fake.calls[0]).toMatchObject({ operation: 'update', payload: { status: 'called' } });
    expect(fake.calls[0].filters).toContainEqual(['eq', 'id', 'queue-1']);
  });

  it('a doctor who calls a patient takes the patient', async () => {
    start(() => ({ data: row() }));
    await mutate(() => useCallNextPatient(), 'queue-1');
    expect(fake.written('patient_queue', 'update')).toMatchObject([
      { status: 'called', assigned_to: mockProfile.id },
    ]);
  });

  it('a nurse who calls a token keeps the doctor the patient is waiting for', async () => {
    mockUseAuth.mockReturnValue(createMockAuthContext({ primaryRole: 'nurse' }));
    start(() => ({ data: row() }));
    await mutate(() => useCallNextPatient(), 'queue-1');
    expect(fake.written('patient_queue', 'update')[0]).not.toHaveProperty('assigned_to');
  });

  it('completing a visit closes the appointment, and says so when it could not', async () => {
    start((call) =>
      call.table === 'appointments'
        ? { error: { message: 'refused' } }
        : { data: row({ appointment_id: 'appt-1' }) }
    );
    await mutate(() => useCompleteService(), 'queue-1');
    expect(fake.written('patient_queue', 'update')).toMatchObject([{ status: 'completed' }]);
    expect(fake.written('appointments', 'update')).toEqual([{ status: 'completed' }]);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('still open'));
    expect(fake.refusedWrites()).toEqual([]);
  });
});

const NO_FUNCTION = { error: { code: 'PGRST202', message: 'Could not find the function' } };

describe('claim and route (ADR-0012)', () => {
  it('claims through the database function when it is installed', async () => {
    start(() => ({ data: row({ status: 'in_service' }) }));
    await mutate(() => useClaimQueuePatient(), 'queue-1');
    expect(fake.calls.map((call) => call.operation)).toEqual(['rpc']);
  });

  it('without the function, one conditional update decides which doctor wins', async () => {
    start((call) => (call.operation === 'rpc' ? NO_FUNCTION : { data: null }));
    await mutate(() => useClaimQueuePatient(), 'queue-1');
    const update = fake.calls[1];
    expect(update).toMatchObject({
      operation: 'update',
      payload: { status: 'in_service', assigned_to: mockProfile.id },
    });
    expect(update.filters).toContainEqual(['in', 'status', ['waiting', 'called']]);
    expect(toast.error).toHaveBeenCalledWith('Another clinician just claimed this patient.');
    expect(fake.refusedWrites()).toEqual([]);
  });

  const route = { queueEntryId: 'queue-1', doctorId: 'dr-1', patientId: 'patient-1' };

  it('says the doctor has a notice only when one was sent', async () => {
    start(() => ({ data: row() }));
    await mutate(() => useRouteQueuePatient(), route);
    expect(trigger).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: 'patient-1', data: { doctorId: 'dr-1' } })
    );
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('has a notice'));

    vi.clearAllMocks();
    trigger.mockResolvedValue({ told: 0 });
    await mutate(() => useRouteQueuePatient(), route);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('Call the doctor'));
  });

  it('without the function, routes on live columns and names what was not saved', async () => {
    start((call) => (call.operation === 'rpc' ? NO_FUNCTION : { data: row() }));
    await mutate(() => useRouteQueuePatient(), {
      ...route,
      notes: 'Chest pain',
      room: 'Room 2',
      emergencyBypass: true,
      bypassRationale: 'Severe breathlessness',
    });
    expect(fake.written('patient_queue', 'update')).toMatchObject([
      {
        status: 'called',
        assigned_to: 'dr-1',
        priority: 'emergency',
        notes: 'Chest pain [EMERGENCY BYPASS: Severe breathlessness]',
      },
    ]);
    expect(fake.written('activity_logs')).toMatchObject([
      { action_type: 'emergency_triage_bypass', entity_id: 'queue-1' },
    ]);
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('Not saved: room'));
    expect(fake.refusedWrites()).toEqual([]);
  });

  it('refuses a bypass without a reason', async () => {
    await mutate(() => useRouteQueuePatient(), { ...route, emergencyBypass: true });
    expect(fake.calls).toEqual([]);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('rationale'));
  });
});
