import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import {
  localDay,
  useAppointments,
  useCheckInAppointment,
  useTodayAppointments,
  useUpdateAppointment,
} from '@/lib/hooks/appointments';
import { schemaProblems } from '../../../tests/support/schema';
import type { RecordedCall } from '../frontdesk/recordingSupabase';
import { createMockAuthContext } from '../mocks/auth';

const db = await vi.hoisted(async () =>
  (await import('../frontdesk/recordingSupabase')).recordingSupabase()
);
vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => createMockAuthContext() }));
vi.mock('@/hooks/useActivityLog', () => ({
  useActivityLog: () => ({ logActivity: vi.fn().mockResolvedValue(undefined) }),
}));
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), warning: vi.fn() }),
}));

const render = <T,>(hook: () => T) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(hook, { wrapper }).result;
};
const run = async <I, O>(
  hook: () => { mutateAsync: (input: I) => Promise<O> },
  input: I
): Promise<O> => {
  const result = render(hook);
  let outcome: Promise<O>;
  await act(async () => {
    outcome = result.current.mutateAsync(input);
    await outcome.catch(() => undefined);
  });
  return outcome!;
};
const visit = {
  id: 'a1',
  hospital_id: 'h1',
  patient_id: 'p1',
  scheduled_date: '2026-12-30',
  scheduled_time: '10:00:00',
};
const fails = (table: string, operation: string) => (call: RecordedCall) =>
  call.table === table && call.operation === operation;

beforeEach(() => {
  db.reset();
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('which appointments are read', () => {
  it('takes today from the clock on the wall: at 01:00 in India it is still yesterday in UTC', async () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    vi.useFakeTimers({ now: new Date('2026-12-28T19:30:00Z'), toFake: ['Date'] });
    expect(localDay()).toBe('2026-12-29');
    db.respond(() => ({ data: [] }));
    const result = render(useTodayAppointments);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(db.find('appointments', 'select')[0].filters).toContainEqual([
      'eq',
      'scheduled_date',
      '2026-12-29',
    ]);
  });

  it('reads on after the first 1000 rows, so a busy month is complete', async () => {
    db.respond((call) => {
      const [, from] = call.filters.find(([method]) => method === 'range')!;
      return { data: Array.from({ length: from === 0 ? 1000 : 3 }, () => visit) };
    });
    const result = render(() => useAppointments({ from: '2026-12-01', to: '2026-12-31' }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(1003);
  });

  it('starts 30 days back without a day, so old visits do not push out the coming ones', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-28T06:00:00Z'), toFake: ['Date'] });
    db.respond(() => ({ data: [] }));
    const result = render(() => useAppointments());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(db.find('appointments', 'select')[0].filters).toContainEqual([
      'gte',
      'scheduled_date',
      '2026-11-28',
    ]);
  });

  it('fails when the read fails', async () => {
    db.respond(() => ({ error: { message: 'offline' } }));
    const result = render(() => useAppointments('2026-12-30'));
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe('cancelling an appointment', () => {
  const cancel = () =>
    run(useUpdateAppointment, {
      id: 'a1',
      status: 'cancelled' as const,
      cancellationReason: 'Doctor on leave',
    });

  it('saves the reason, frees the time and tells the patient', async () => {
    db.respond((call) => {
      if (call.table === 'appointments') return { data: { ...visit, status: 'cancelled' } };
      if (call.table === 'patients') return { data: { user_id: 'user-p1' } };
      return undefined;
    });
    await cancel();
    const { payload } = db.find('appointments', 'update')[0];
    expect(schemaProblems('appointments', payload!, 'update')).toEqual([]);
    expect(payload).toEqual({ status: 'cancelled', cancellation_reason: 'Doctor on leave' });
    expect(db.find('time_slots', 'update')[0].payload).toEqual({
      is_booked: false,
      appointment_id: null,
    });
    const notice = db.find('notifications', 'insert')[0].payload!;
    expect(schemaProblems('notifications', notice)).toEqual([]);
    expect(notice).toMatchObject({
      recipient_id: 'user-p1',
      message: expect.stringContaining('Wednesday 30 Dec 2026 at 10:00 is cancelled'),
    });
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('message in the portal'));
  });

  it('asks the desk to phone a patient who does not use the portal', async () => {
    db.respond((call) => {
      if (call.table === 'appointments') return { data: { ...visit, status: 'cancelled' } };
      if (call.table === 'patients') return { data: { user_id: null } };
      return undefined;
    });
    await cancel();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith(
      'Appointment cancelled',
      expect.objectContaining({ description: expect.stringContaining('phone them') })
    );
  });

  it('frees nothing and tells nobody when the appointment did not change', async () => {
    db.respond(() => ({ error: { message: 'offline' } }));
    await expect(cancel()).rejects.toMatchObject({ message: 'offline' });
    expect(db.find('time_slots', 'update')).toHaveLength(0);
    expect(db.find('notifications', 'insert')).toHaveLength(0);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('did not change'));
  });
});

describe('checking in a booked patient', () => {
  const checkIn = () => run(useCheckInAppointment, { appointmentId: 'a1' });
  const answers = (waiting: object[] = [], fail?: (call: RecordedCall) => boolean) =>
    db.respond((call) => {
      if (fail?.(call)) return { error: { message: 'offline' } };
      if (call.table === 'appointments' && call.operation === 'select')
        return { data: { patient_id: 'p1', priority: 'high', doctor_id: 'dr-1' } };
      if (call.table === 'patient_queue' && call.operation === 'select') return { data: waiting };
      if (call.table === 'patient_queue') return { data: { id: 'q1', ...call.payload } };
      if (call.table === 'appointments') return { data: { id: 'a1' } };
      return undefined;
    });

  beforeEach(() => db.respondRpc(() => ({ data: 7 })));

  it('puts the patient in the queue first, then marks the appointment', async () => {
    answers();
    await expect(checkIn()).resolves.toMatchObject({ queue_number: 7 });
    const writes = db.calls.filter(({ operation }) => operation !== 'select');
    expect(writes.map(({ table }) => table)).toEqual(['patient_queue', 'appointments']);
    expect(schemaProblems('patient_queue', writes[0].payload!)).toEqual([]);
    expect(schemaProblems('appointments', writes[1].payload!, 'update')).toEqual([]);
    expect(writes[0].payload).toMatchObject({ priority: 'high', assigned_to: 'dr-1' });
    expect(writes[1].payload).toMatchObject({ status: 'checked_in', queue_number: 7 });
  });

  it('never marks the appointment when the queue entry was not saved', async () => {
    answers([], fails('patient_queue', 'insert'));
    await expect(checkIn()).rejects.toMatchObject({ message: 'offline' });
    expect(db.find('appointments', 'update')).toHaveLength(0);
  });

  it('keeps the place of someone who is waiting already', async () => {
    answers([{ id: 'q0', queue_number: 3, appointment_id: null }]);
    await expect(checkIn()).resolves.toMatchObject({ queue_number: 3 });
    expect(db.find('patient_queue', 'insert')).toHaveLength(0);
    expect(db.find('patient_queue', 'update')[0].payload).toEqual({ appointment_id: 'a1' });
  });

  it('is a failure when the database refuses the change without an error', async () => {
    db.respond((call) => {
      if (call.table === 'appointments')
        return { data: call.operation === 'select' ? { patient_id: 'p1' } : null };
      return { data: call.operation === 'select' ? [] : { id: 'q1', queue_number: 7 } };
    });
    await expect(checkIn()).rejects.toThrow('in the queue, but the appointment still shows');
  });
});
