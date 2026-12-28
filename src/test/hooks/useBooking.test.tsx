import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useAnswerAppointmentRequest,
  useBookAppointment,
  useCreateAppointmentRequest,
  useCreateAvailability,
  useDoctorAvailability,
  useFreeTimes,
  useGenerateTimeSlots,
  useSetSlotsClosed,
  useUpdateAppointment,
  type Booking,
} from '@/lib/hooks/appointments';
import { schemaProblems } from '../../../tests/support/schema';
import type { RecordedCall } from '../frontdesk/recordingSupabase';
import { createMockAuthContext } from '../mocks/auth';

const db = await vi.hoisted(async () =>
  (await import('../frontdesk/recordingSupabase')).recordingSupabase()
);
const auth = vi.hoisted(() => ({ roles: ['receptionist'] }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => createMockAuthContext({ roles: auth.roles, primaryRole: auth.roles[0] }),
}));
vi.mock('@/hooks/useActivityLog', () => ({ useActivityLog: () => ({ logActivity: vi.fn() }) }));
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), warning: vi.fn() }),
}));

const offline = { error: { message: 'offline' } };
const doctor = { id: 'dr-1', first_name: 'Ananya', last_name: 'Iyer' };
const booking: Booking = {
  patientId: 'p1',
  doctor,
  day: '2026-12-30',
  time: '10:00',
  minutes: 15,
  type: 'consultation',
  priority: 'normal',
  reason: 'Knee pain',
};

type World = {
  sameDay?: object[];
  request?: string;
  slotTaken?: boolean;
  signIn?: string | null;
  fail?: (call: RecordedCall) => boolean;
};
const world =
  ({ sameDay = [], request = 'pending', slotTaken, signIn = 'user-p1', fail }: World = {}) =>
  (call: RecordedCall) => {
    if (fail?.(call)) return offline;
    const key = `${call.table} ${call.operation}`;
    if (key === 'appointments select') return { data: sameDay };
    if (key === 'appointments insert') return { data: { id: 'new' } };
    if (key === 'appointments update') return { data: { id: 'old' } };
    if (key === 'appointment_requests select') return { data: { status: request } };
    if (key === 'appointment_requests update')
      return { data: request === 'pending' ? { id: 'r1' } : null };
    if (key === 'time_slots update') return { data: slotTaken ? null : { id: 's1' } };
    if (key === 'patients select') return { data: { user_id: signIn } };
    return undefined;
  };

const render = <T,>(hook: () => T) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(hook, { wrapper }).result;
};
/** Runs a mutation and hands back its promise, settled. */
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
const book = (changes: Partial<Booking> = {}) =>
  run(useBookAppointment, { ...booking, ...changes });
const only = (table: string, operation: RecordedCall['operation']) => {
  const calls = db.find(table, operation);
  expect(calls).toHaveLength(1);
  return calls[0];
};

beforeEach(() => {
  auth.roles = ['receptionist'];
  db.reset();
  db.respond(world());
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe('booking an appointment', () => {
  it('saves a row the live database accepts, and sends no message for a booking made at the desk', async () => {
    await expect(book()).resolves.toEqual({
      appointmentId: 'new',
      notice: undefined,
      requestStillOpen: false,
    });
    const { payload } = only('appointments', 'insert');
    expect(schemaProblems('appointments', payload!)).toEqual([]);
    expect(payload).toMatchObject({
      patient_id: 'p1',
      doctor_id: 'dr-1',
      scheduled_date: '2026-12-30',
      scheduled_time: '10:00',
      duration_minutes: 15,
      status: 'scheduled',
      reason_for_visit: 'Knee pain',
    });
    expect(db.find('notifications', 'insert')).toHaveLength(0);
  });

  it('refuses a time the doctor is already booked for', async () => {
    db.respond(
      world({
        sameDay: [
          {
            id: 'x',
            patient_id: 'p2',
            doctor_id: 'dr-1',
            scheduled_date: '2026-12-30',
            scheduled_time: '09:50:00',
            duration_minutes: 20,
          },
        ],
      })
    );
    await expect(book()).rejects.toThrow('Dr Iyer is booked at 10:00');
    expect(db.find('appointments', 'insert')).toHaveLength(0);
  });

  it('refuses a second appointment for the patient at the same time, with any doctor', async () => {
    db.respond(
      world({
        sameDay: [
          {
            id: 'x',
            patient_id: 'p1',
            doctor_id: 'dr-9',
            scheduled_date: '2026-12-30',
            scheduled_time: '10:00:00',
            duration_minutes: 15,
          },
        ],
      })
    );
    await expect(book()).rejects.toThrow('This patient already has an appointment at 10:00');
  });

  it('refuses a time that a visit of the evening before runs into', async () => {
    const late = {
      id: 'x',
      patient_id: 'p1',
      doctor_id: 'dr-9',
      scheduled_date: '2026-12-29',
      scheduled_time: '23:30:00',
      duration_minutes: 60,
    };
    db.respond(world({ sameDay: [late] }));
    await expect(book({ time: '00:15' })).rejects.toThrow(
      'This patient already has an appointment on Tuesday 29 Dec 2026 at 23:30.'
    );
    expect(db.find('appointments', 'insert')).toHaveLength(0);
  });

  it('books nothing when the check for clashes fails', async () => {
    db.respond(world({ fail: (c) => c.table === 'appointments' && c.operation === 'select' }));
    await expect(book()).rejects.toMatchObject({ message: 'offline' });
    expect(db.find('appointments', 'insert')).toHaveLength(0);
  });

  it('takes the slot first, only if it is still free, then ties it to the appointment', async () => {
    await book({ slotId: 's1' });
    const [take, link] = db.find('time_slots', 'update');
    expect(take.filters).toContainEqual(['not', 'is_booked', 'is', true]);
    expect(link.payload).toEqual({ appointment_id: 'new' });
    for (const call of [take, link])
      expect(schemaProblems('time_slots', call.payload!, 'update')).toEqual([]);
  });

  it('books nothing when another desk took the slot a moment ago', async () => {
    db.respond(world({ slotTaken: true }));
    await expect(book({ slotId: 's1' })).rejects.toThrow('Someone just booked 10:00');
    expect(db.find('appointments', 'insert')).toHaveLength(0);
  });

  it('names the reason when the database finds a booking that the check here did not', async () => {
    const free = world();
    db.respond((call) =>
      call.table === 'appointments' && call.operation === 'insert'
        ? { error: { code: '23P01', message: 'refused' } }
        : free(call)
    );
    await expect(book()).rejects.toThrow('Someone just booked 10:00. Choose another time.');
  });

  it('gives the slot back when the appointment is not saved', async () => {
    db.respond(world({ fail: (c) => c.table === 'appointments' && c.operation === 'insert' }));
    await expect(book({ slotId: 's1' })).rejects.toMatchObject({ message: 'offline' });
    expect(db.find('time_slots', 'update').at(-1)!.payload).toEqual({ is_booked: false });
  });
});

describe('moving an appointment', () => {
  it('changes the same row, frees the old slot and tells the patient', async () => {
    db.respond(
      world({
        // Its own old time does not block it.
        sameDay: [
          {
            id: 'old',
            patient_id: 'p1',
            doctor_id: 'dr-1',
            scheduled_date: '2026-12-30',
            scheduled_time: '10:05:00',
            duration_minutes: 15,
          },
        ],
      })
    );
    await expect(book({ appointmentId: 'old' })).resolves.toMatchObject({ notice: 'told' });
    expect(db.find('appointments', 'insert')).toHaveLength(0);
    const { payload } = only('appointments', 'update');
    expect(schemaProblems('appointments', payload!, 'update')).toEqual([]);
    expect(payload).not.toHaveProperty('status');
    const freed = only('time_slots', 'update');
    expect(freed.payload).toEqual({ is_booked: false, appointment_id: null });
    expect(freed.filters).toContainEqual(['eq', 'appointment_id', 'old']);
    expect(only('notifications', 'insert').payload).toMatchObject({
      recipient_id: 'user-p1',
      title: 'Your appointment has moved',
      message: expect.stringContaining('Wednesday 30 Dec 2026 at 10:00 with Dr Ananya Iyer'),
    });
  });
});

describe('a nurse, who may change an appointment but not the slot it holds', () => {
  beforeEach(() => {
    auth.roles = ['nurse'];
  });
  const refusal = 'Only the front desk, the doctor or an administrator';

  it('is told so before anything is booked', async () => {
    await expect(book({ slotId: 's1' })).rejects.toThrow(refusal);
    expect(db.calls.filter(({ operation }) => operation !== 'select')).toEqual([]);
  });

  it('is told so before the appointment is moved or cancelled', async () => {
    const answers = world();
    db.respond((call) =>
      call.table === 'time_slots' && call.operation === 'select'
        ? { data: [{ id: 's1' }] }
        : answers(call)
    );
    await expect(book({ appointmentId: 'old' })).rejects.toThrow(refusal);
    await expect(run(useUpdateAppointment, { id: 'old', status: 'cancelled' })).rejects.toThrow(
      refusal
    );
    expect(db.calls.filter(({ operation }) => operation !== 'select')).toEqual([]);
  });

  it('can book on any other day', async () => {
    await expect(book()).resolves.toMatchObject({ appointmentId: 'new' });
  });
});

describe('confirming a portal request', () => {
  it('creates the appointment, links the request to it and tells the patient', async () => {
    await expect(book({ requestId: 'r1' })).resolves.toEqual({
      appointmentId: 'new',
      notice: 'told',
      requestStillOpen: false,
    });
    expect(db.find('appointments', 'insert')).toHaveLength(1);
    const { payload } = only('appointment_requests', 'update');
    expect(schemaProblems('appointment_requests', payload!, 'update')).toEqual([]);
    expect(payload).toMatchObject({ status: 'approved', created_appointment_id: 'new' });
    const notice = only('notifications', 'insert').payload!;
    expect(schemaProblems('notifications', notice)).toEqual([]);
    expect(notice).toMatchObject({ title: 'Your appointment is booked' });
    expect(notice.message).toContain('photo ID');
  });

  it('books nothing for a request someone else has answered', async () => {
    db.respond(world({ request: 'approved' }));
    await expect(book({ requestId: 'r1' })).rejects.toThrow('answered this request already');
    expect(db.find('appointments', 'insert')).toHaveLength(0);
  });

  it('says so when the appointment is booked but the request did not close', async () => {
    db.respond(
      world({ fail: (c) => c.table === 'appointment_requests' && c.operation === 'update' })
    );
    await expect(book({ requestId: 'r1' })).resolves.toMatchObject({ requestStillOpen: true });
  });

  it('says so as well when the database refuses to close it without an error', async () => {
    const answers = world();
    db.respond((call) =>
      call.table === 'appointment_requests' && call.operation === 'update'
        ? { data: null }
        : answers(call)
    );
    await expect(book({ requestId: 'r1' })).resolves.toMatchObject({ requestStillOpen: true });
  });

  describe('when another desk answers it at the same moment', () => {
    const answeredWith = (created_appointment_id: string | null) => {
      const answers = world();
      let reads = 0;
      db.respond((call) => {
        if (call.table !== 'appointment_requests') return answers(call);
        if (call.operation === 'update') return { data: null };
        return reads++ ? { data: { status: 'approved', created_appointment_id } } : answers(call);
      });
    };

    it('takes its own booking back and tells the patient nothing', async () => {
      answeredWith('theirs');
      await expect(book({ requestId: 'r1' })).rejects.toThrow('Your booking was not kept');
      const { payload, filters } = only('appointments', 'update');
      expect(payload).toMatchObject({ status: 'cancelled' });
      expect(schemaProblems('appointments', payload!, 'update')).toEqual([]);
      expect(filters).toContainEqual(['eq', 'id', 'new']);
      expect(db.find('notifications', 'insert')).toHaveLength(0);
    });

    it('keeps the booking when the answer was its own', async () => {
      answeredWith('new');
      await expect(book({ requestId: 'r1' })).resolves.toMatchObject({ requestStillOpen: false });
      expect(db.find('appointments', 'update')).toHaveLength(0);
    });
  });

  it('does not book twice when Confirm is pressed again after that', async () => {
    db.respond(
      world({
        sameDay: [
          {
            id: 'first',
            patient_id: 'p1',
            doctor_id: 'dr-1',
            scheduled_date: '2026-12-30',
            scheduled_time: '10:00:00',
            duration_minutes: 15,
          },
        ],
      })
    );
    await expect(book({ requestId: 'r1' })).resolves.toMatchObject({ appointmentId: 'first' });
    expect(db.find('appointments', 'insert')).toHaveLength(0);
    expect(only('appointment_requests', 'update').payload).toMatchObject({
      created_appointment_id: 'first',
    });
  });

  it.each([
    ['no_sign_in', { signIn: null }],
    ['failed', { fail: (c: RecordedCall) => c.table === 'notifications' }],
  ])('reports "%s" when the message did not reach the portal', async (notice, answers) => {
    db.respond(world(answers));
    await expect(book({ requestId: 'r1' })).resolves.toMatchObject({ notice });
  });
});

describe('answering a portal request without booking', () => {
  const answer = (kind: 'rejected' | 'reschedule_requested') =>
    run(useAnswerAppointmentRequest, {
      requestId: 'r1',
      patientId: 'p1',
      answer: kind,
      message: 'Dr Iyer is on leave.',
    });

  it.each(['rejected', 'reschedule_requested'] as const)(
    'saves "%s" and gives the patient the words the desk wrote',
    async (kind) => {
      await expect(answer(kind)).resolves.toBe('told');
      const { payload } = only('appointment_requests', 'update');
      expect(schemaProblems('appointment_requests', payload!, 'update')).toEqual([]);
      expect(payload).toMatchObject({ status: kind });
      expect(only('notifications', 'insert').payload).toMatchObject({
        message: 'Dr Iyer is on leave.',
      });
    }
  );

  it('does not overwrite an answer that was given a moment ago', async () => {
    db.respond(world({ request: 'approved' }));
    await expect(answer('rejected')).rejects.toThrow('answered this request already');
    expect(db.find('notifications', 'insert')).toHaveLength(0);
  });
});

describe('a request made in the portal', () => {
  const ask = async (patient: object) => {
    auth.roles = ['patient'];
    db.respond((call) =>
      call.table === 'patients'
        ? { data: { id: 'p1', hospital_id: 'h1', phone: '98400 12345', ...patient } }
        : call.operation === 'insert'
          ? { data: call.payload }
          : { data: [] }
    );
    await run(useCreateAppointmentRequest, {
      appointment_type: 'consultation',
      preferred_date: '2026-12-30',
    });
    return only('appointment_requests', 'insert').payload!;
  };

  it('is accepted by a database without the identity columns', async () => {
    const payload = await ask({});
    expect(schemaProblems('appointment_requests', payload)).toEqual([]);
    expect(payload.status).toBe('pending');
    expect(payload).not.toHaveProperty('verification_tier');
  });

  it('waits for confirmation when nobody has seen a photo ID', async () => {
    const payload = await ask({ is_identity_verified: false });
    expect(schemaProblems('appointment_requests', payload)).toEqual([]);
    expect(payload).toMatchObject({ status: 'pending_confirmation', verification_tier: 'tier1' });
  });

  it("does not look through other people's records from the patient's own account", async () => {
    await ask({ is_identity_verified: false });
    for (const call of db.find('patients', 'select'))
      expect(call.filters).toContainEqual(['eq', 'user_id', 'test-user-id']);
  });
});

describe('the hours and slots of a doctor', () => {
  it('reads free times for the weekday of the day that was chosen, west of UTC as well', async () => {
    vi.stubEnv('TZ', 'America/New_York');
    const result = render(() => useFreeTimes('dr-1', '2026-12-30'));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(only('doctor_availability', 'select').filters).toContainEqual(['eq', 'day_of_week', 3]);
    expect(result.current.data).toEqual({ isOpen: false, times: [] });
  });

  it.each(['time_slots', 'doctor_availability', 'appointments'])(
    'fails when %s does not load, instead of offering a time that may be taken',
    async (table) => {
      db.respond(world({ fail: (call) => call.table === table }));
      const result = render(() => useFreeTimes('dr-1', '2026-12-30'));
      await waitFor(() => expect(result.current.isError).toBe(true));
    }
  );

  it('shows the hours of the doctor that was chosen, not of everyone', async () => {
    const result = render(() => useDoctorAvailability('dr-1'));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(only('doctor_availability', 'select').filters).toContainEqual([
      'eq',
      'doctor_id',
      'dr-1',
    ]);
  });

  const hours = {
    doctor_id: 'dr-1',
    day_of_week: 3,
    start_time: '09:00',
    end_time: '13:00',
    slot_duration_minutes: 15,
    is_telemedicine: false,
  };

  it('saves weekly hours for an administrator, and refuses the desk, as the database does', async () => {
    await expect(run(useCreateAvailability, hours)).rejects.toThrow('Only the doctor');
    auth.roles = ['admin'];
    await run(useCreateAvailability, hours);
    const { payload } = only('doctor_availability', 'insert');
    expect(schemaProblems('doctor_availability', payload!)).toEqual([]);
  });

  it('refuses hours that end before they start', async () => {
    auth.roles = ['doctor'];
    await expect(run(useCreateAvailability, { ...hours, end_time: '08:00' })).rejects.toThrow(
      'after the start time'
    );
  });

  it('lays out a day around the slots that are booked or closed', async () => {
    db.respond((call) => {
      if (call.table === 'doctor_availability')
        return { data: [{ ...hours, end_time: '10:00:00', start_time: '09:00:00' }] };
      if (call.table === 'time_slots' && call.operation === 'select')
        return { data: [{ start_time: '09:15:00', end_time: '09:30:00', is_booked: true }] };
      return undefined;
    });
    await expect(run(useGenerateTimeSlots, { doctorId: 'dr-1', date: '2026-12-30' })).resolves.toBe(
      3
    );
    expect(only('time_slots', 'delete').filters).toContainEqual(['not', 'is_booked', 'is', true]);
    const rows = only('time_slots', 'insert').payload as unknown as Record<string, unknown>[];
    expect(rows.map((row) => row.start_time)).toEqual(['09:00', '09:30', '09:45']);
    expect(rows.map((row) => row.end_time)).toEqual(['09:15', '09:45', '10:00']);
    for (const row of rows) expect(schemaProblems('time_slots', row)).toEqual([]);
  });

  it('does not lay out a day again for a doctor, whom the database refuses without an error', async () => {
    auth.roles = ['doctor'];
    db.respond((call) => {
      if (call.table === 'doctor_availability') return { data: [hours] };
      // The free slot is still there after the delete.
      if (call.table === 'time_slots' && call.operation === 'select')
        return { data: [{ start_time: '09:00:00', end_time: '09:30:00', is_booked: false }] };
      return undefined;
    });
    await expect(
      run(useGenerateTimeSlots, { doctorId: 'dr-1', date: '2026-12-30' })
    ).rejects.toThrow('Only the front desk or an administrator');
    expect(db.find('time_slots', 'insert')).toHaveLength(0);
  });

  it('says how many slots did not change', async () => {
    db.respond((call) => (call.operation === 'update' ? { data: [{ id: 's1' }] } : undefined));
    await run(useSetSlotsClosed, { slotIds: ['s1', 's2'], closed: true });
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('1 slot did not change'));
  });

  it('closes free slots and leaves booked ones alone', async () => {
    await run(useSetSlotsClosed, { slotIds: ['s1', 's2'], closed: true });
    const call = only('time_slots', 'update');
    expect(schemaProblems('time_slots', call.payload!, 'update')).toEqual([]);
    expect(call.filters).toEqual([
      ['in', 'id', ['s1', 's2']],
      ['is', 'appointment_id', null],
    ]);
  });
});
