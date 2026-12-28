import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUnifiedCheckIn, type CheckInInput } from '@/hooks/useUnifiedCheckIn';
import { schemaProblems } from '../../../tests/support/schema';
import type { RecordedCall } from '../frontdesk/recordingSupabase';
import { createMockAuthContext } from '../mocks/auth';

const db = await vi.hoisted(async () =>
  (await import('../frontdesk/recordingSupabase')).recordingSupabase()
);
const triggerWorkflow = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => createMockAuthContext({ primaryRole: 'receptionist' }),
}));
vi.mock('@/hooks/useWorkflowOrchestrator', () => ({
  useWorkflowOrchestrator: () => ({ triggerWorkflow }),
  WORKFLOW_EVENT_TYPES: { PATIENT_CHECKED_IN: 'patient_checked_in' },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

const patient = { id: 'p1', first_name: 'Asha', last_name: '', mrn: 'MRN-1' };
const booked = { patient_id: 'p1', priority: 'normal', doctor_id: 'dr-1' };

/** Nobody is waiting, unless `waiting` says so. */
const answers =
  ({ waiting, fail }: { waiting?: object; fail?: (call: RecordedCall) => boolean } = {}) =>
  (call: RecordedCall) => {
    if (fail?.(call)) return { error: { message: 'offline' } };
    if (call.table === 'appointments' && call.operation === 'select') return { data: booked };
    if (call.table === 'patient_queue' && call.operation === 'insert')
      return { data: { id: 'q1', ...call.payload } };
    if (call.table === 'patient_queue' && call.operation === 'select') {
      if (!waiting) return { data: call.filters.some(([m]) => m === 'maybeSingle') ? null : [] };
      return { data: call.filters.some(([m]) => /single/i.test(m)) ? waiting : [waiting] };
    }
    if (call.operation === 'update') return { data: { id: 'saved' } };
    return undefined;
  };

const checkIn = async (input: Partial<CheckInInput> = {}) => {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useUnifiedCheckIn(), { wrapper });
  let outcome: Promise<Awaited<ReturnType<typeof result.current.checkIn>>>;
  await act(async () => {
    outcome = result.current.checkIn({ patient, ...input });
    await outcome.catch(() => undefined);
  });
  return outcome!;
};

beforeEach(() => {
  db.reset();
  db.respondRpc(() => ({ data: 7 }));
  db.respond(answers());
  triggerWorkflow.mockReset().mockResolvedValue({ told: 2 });
});

const everyWriteFitsTheLiveSchema = () => {
  const problems = db.calls
    .filter((call) => call.payload)
    .flatMap((call) =>
      schemaProblems(call.table, call.payload!, call.operation === 'insert' ? 'insert' : 'update')
    );
  expect(problems).toEqual([]);
};

describe('checking in', () => {
  it('puts a walk-in in the queue with the reason, and says how many nurses were told', async () => {
    await expect(
      checkIn({ priority: 'high', reason: 'Fever for three days' })
    ).resolves.toMatchObject({ queueNumber: 7, told: 2, identityNotSaved: false });
    expect(db.find('patient_queue', 'insert')[0].payload).toMatchObject({
      patient_id: 'p1',
      priority: 'high',
      notes: 'Fever for three days',
    });
    everyWriteFitsTheLiveSchema();
  });

  it('adds a booked patient to the queue before the appointment says "checked in"', async () => {
    await checkIn({ appointmentId: 'a1' });
    const order = db.calls
      .filter((call) => call.payload && call.table !== 'activity_logs')
      .map((call) => `${call.operation} ${call.table}`);
    expect(order).toEqual(['insert patient_queue', 'update appointments']);
    expect(db.find('patient_queue', 'insert')[0].payload).toMatchObject({
      appointment_id: 'a1',
      assigned_to: 'dr-1',
    });
    everyWriteFitsTheLiveSchema();
  });

  it.each([
    ['walk-in', undefined],
    ['appointment', 'a1'],
  ])(
    'throws when the queue refuses a %s, so no screen can call it done',
    async (_, appointmentId) => {
      db.respond(
        answers({ fail: (call) => call.table === 'patient_queue' && call.operation === 'insert' })
      );
      await expect(checkIn({ appointmentId })).rejects.toMatchObject({ message: 'offline' });
      expect(db.find('appointments', 'update')).toHaveLength(0);
      expect(triggerWorkflow).not.toHaveBeenCalled();
    }
  );

  it('ties someone who is already waiting to the appointment, without a second entry', async () => {
    const waiting = {
      id: 'q9',
      queue_number: 3,
      notes: null,
      priority: 'normal',
      appointment_id: null,
    };
    db.respond(answers({ waiting }));
    await expect(checkIn({ appointmentId: 'a1' })).resolves.toMatchObject({ queueNumber: 3 });
    expect(db.find('patient_queue', 'insert')).toHaveLength(0);
    expect(db.find('patient_queue', 'update')[0].payload).toEqual({ appointment_id: 'a1' });
  });
});

describe('isolation', () => {
  it('raises the priority and warns in the queue entry and in the notice', async () => {
    await checkIn({ isolationRequired: true, isolationReason: 'Measles rash', reason: 'Rash' });
    expect(db.find('patient_queue', 'insert')[0].payload).toMatchObject({
      priority: 'urgent',
      notes: '[ISOLATION REQUIRED] Measles rash\nRash',
    });
    expect(triggerWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({
        priority: 'urgent',
        data: expect.objectContaining({ isolationRequired: true }),
      })
    );
  });

  it('reaches the entry of a patient who is already waiting, and keeps what it says', async () => {
    db.respond(
      answers({ waiting: { id: 'q9', queue_number: 3, notes: 'Cough', priority: 'high' } })
    );
    await checkIn({ isolationRequired: true });
    const [update] = db.find('patient_queue', 'update');
    expect(update.payload).toMatchObject({ priority: 'urgent' });
    expect(update.payload!.notes).toMatch(/^\[ISOLATION REQUIRED\].*\nCough$/);
  });

  it('is a failure when the warning cannot be saved', async () => {
    db.respond(
      answers({
        waiting: { id: 'q9', queue_number: 3, notes: 'Cough', priority: 'high' },
        fail: (call) => call.table === 'patient_queue' && call.operation === 'update',
      })
    );
    await expect(checkIn({ isolationRequired: true })).rejects.toThrow(/Tell the nurse now/);
  });
});

describe('a write that the database refuses without an error', () => {
  const refuse = (table: string, waiting?: object) =>
    db.respond((call) =>
      call.table === table && call.operation === 'update'
        ? { data: null }
        : answers({ waiting })(call)
    );

  it('never lets an isolation warning go missing', async () => {
    refuse('patient_queue', { id: 'q9', queue_number: 3, notes: 'Cough', priority: 'high' });
    await expect(checkIn({ isolationRequired: true })).rejects.toThrow(/Tell the nurse now/);
  });

  it('says that the photo ID check was not saved', async () => {
    refuse('patients');
    await expect(
      checkIn({ identityChecked: true, patient: { ...patient, is_identity_verified: false } })
    ).resolves.toMatchObject({ identityNotSaved: true });
  });
});

describe('identity check (ADR-0008)', () => {
  const identityWrites = () => db.find('patients', 'update');

  it('is saved on the record', async () => {
    await checkIn({ identityChecked: true, patient: { ...patient, is_identity_verified: false } });
    expect(identityWrites()[0].payload).toMatchObject({
      is_identity_verified: true,
      identity_verified_by: 'test-profile-id',
    });
    everyWriteFitsTheLiveSchema();
  });

  it('writes nothing where the database has no such column, or the ID was seen before', async () => {
    await checkIn({ identityChecked: true });
    await checkIn({ identityChecked: true, patient: { ...patient, is_identity_verified: true } });
    expect(identityWrites()).toHaveLength(0);
  });

  it('does not undo the check-in when it cannot be saved', async () => {
    db.respond(answers({ fail: (call) => call.table === 'patients' }));
    await expect(
      checkIn({ identityChecked: true, patient: { ...patient, is_identity_verified: false } })
    ).resolves.toMatchObject({ queueNumber: 7, identityNotSaved: true });
  });
});
