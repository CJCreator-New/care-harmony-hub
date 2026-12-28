import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScheduleAppointmentModal } from '@/components/appointments/ScheduleAppointmentModal';
import { ReceptionistDashboard } from '@/components/dashboard/ReceptionistDashboard';
import { PortalRequests } from '@/components/receptionist/PortalRequests';
import type { RecordedCall } from './recordingSupabase';
import { createMockAuthContext } from '../mocks/auth';

const db = await vi.hoisted(async () => (await import('./recordingSupabase')).recordingSupabase());
vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => createMockAuthContext({ roles: ['receptionist'], primaryRole: 'receptionist' }),
}));
vi.mock('@/hooks/useActivityLog', () => ({ useActivityLog: () => ({ logActivity: vi.fn() }) }));
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), warning: vi.fn() }),
}));
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// A Wednesday, 09:00 in India.
const NOW = new Date('2026-12-30T03:30:00Z');
const person = (id: string, first_name: string, last_name: string, phone: string) => ({
  id,
  first_name,
  last_name,
  phone,
  mrn: `MRN-${id}`,
  date_of_birth: '1986-07-01',
  gender: 'male' as const,
});
const raju = person('p1', 'Raju', '', '98400 12345');
const doctor = { id: 'dr-1', user_id: 'u-dr', first_name: 'Ananya', last_name: 'Iyer' };
const request = {
  id: 'r1',
  patient_id: 'p1',
  patient: raju,
  doctor_id: 'dr-1',
  doctor,
  status: 'pending',
  preferred_date: '2026-12-31',
  preferred_time: '09:15:00',
  alternate_date: null,
  alternate_time: null,
  appointment_type: 'consultation',
  reason_for_visit: 'Headache',
  created_at: '2026-12-29T09:00:00Z',
};
const queued = (id: string, queue_number: number, assigned_to: string | null) => ({
  id,
  queue_number,
  assigned_to,
  status: 'waiting',
  priority: 'normal',
  patient_id: id,
  created_at: `2026-12-30T03:0${queue_number}:00Z`,
  check_in_time: `2026-12-30T03:0${queue_number}:00Z`,
  patient: person(id, `Patient${queue_number}`, '', ''),
});

let tables: Record<string, object[]>;
let fails: (call: RecordedCall) => boolean;
const answer = (call: RecordedCall) => {
  if (fails(call)) return { error: { message: 'offline' } };
  if (call.operation === 'insert') return { data: { id: 'new', ...call.payload } };
  const rows = tables[call.table] ?? [];
  const isSingle = call.filters.some(([method]) => /single/i.test(method));
  if (call.operation === 'update') return { data: isSingle ? { id: 'x' } : null };
  return { data: isSingle ? (rows[0] ?? null) : rows, count: rows.length };
};
const show = (children: ReactNode) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Kolkata');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  db.reset();
  fails = () => false;
  tables = {
    user_roles: [{ user_id: 'u-dr' }],
    profiles: [doctor],
    doctor_availability: [
      { start_time: '09:00:00', end_time: '10:00:00', slot_duration_minutes: 15 },
    ],
  };
  db.respond(answer);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('booking dialog', () => {
  beforeEach(() => {
    tables.appointment_requests = [request];
  });

  const open = (props = {}) =>
    show(
      <ScheduleAppointmentModal open onOpenChange={() => undefined} patient={raju} {...props} />
    );

  it('opens on the patient of the row, with nothing to search', async () => {
    open();
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Raju')).toBeInTheDocument();
    expect(within(dialog).getByText(/phone ends 2345/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('offers only the free times, and books the one that is pressed', async () => {
    tables.appointments = [
      {
        id: 'x',
        patient_id: 'p9',
        doctor_id: 'dr-1',
        scheduled_time: '09:15:00',
        duration_minutes: 15,
      },
    ];
    open({ request: { ...request, preferred_time: null } });
    expect((await screen.findAllByRole('radio')).map((radio) => radio.textContent)).toEqual([
      '09:00',
      '09:30',
      '09:45',
    ]);
    await userEvent.click(screen.getByRole('radio', { name: '09:30' }));
    await userEvent.click(screen.getByRole('button', { name: 'Book appointment' }));
    await waitFor(() => expect(db.find('appointments', 'insert')).toHaveLength(1));
    expect(db.find('appointments', 'insert')[0].payload).toMatchObject({
      patient_id: 'p1',
      scheduled_date: '2026-12-31',
      scheduled_time: '09:30',
      duration_minutes: 15,
    });
  });

  it('does not book a time that was asked for but is taken', async () => {
    tables.appointments = [
      {
        id: 'x',
        patient_id: 'p9',
        doctor_id: 'dr-1',
        scheduled_time: '09:15:00',
        duration_minutes: 15,
      },
    ];
    open({ request });
    await screen.findAllByRole('radio');
    await userEvent.click(screen.getByRole('button', { name: 'Book appointment' }));
    expect(await screen.findByText('Choose one of the free times')).toBeInTheDocument();
    expect(db.find('appointments', 'insert')).toHaveLength(0);
  });

  it('keeps what was typed and says that nothing was booked when saving fails', async () => {
    fails = (call) => call.table === 'appointments' && call.operation === 'insert';
    open();
    fireEvent.change(await screen.findByLabelText(/^Time/), { target: { value: '11:00' } });
    await userEvent.type(screen.getByLabelText('Reason for visit'), 'Knee pain');
    await userEvent.click(screen.getByRole('button', { name: 'Book appointment' }));
    expect(await screen.findByText('Nothing was booked')).toBeInTheDocument();
    expect(screen.getByLabelText('Reason for visit')).toHaveValue('Knee pain');
  });
});

describe('portal requests', () => {
  beforeEach(() => {
    tables.appointment_requests = [request];
  });

  it('shows who asked, and warns when another record has the same phone number', async () => {
    tables.patients = [person('p2', 'Raju', 'Kumar', '+91 98400 12345')];
    show(<PortalRequests />);
    expect(await screen.findByText('Another record has this phone number')).toBeInTheDocument();
    expect(screen.getByText('Raju Kumar')).toBeInTheDocument();
  });

  it('says so when the check for a second record fails', async () => {
    fails = (call) => call.table === 'patients';
    show(<PortalRequests />);
    expect(await screen.findByRole('alert')).toHaveTextContent('the check for a second record');
  });

  it('never approves anything by itself: each request has its own answer', async () => {
    show(<PortalRequests />);
    expect(
      await screen.findByRole('button', { name: /^Confirm ?the request from Raju$/ })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /auto/i })).not.toBeInTheDocument();
    expect(db.calls.filter(({ operation }) => operation !== 'select')).toHaveLength(0);
  });

  it('keeps the message on screen when the answer is not saved', async () => {
    fails = (call) => call.operation === 'update';
    show(<PortalRequests />);
    await userEvent.click(await screen.findByRole('button', { name: /^Another time ?for Raju$/ }));
    const message = screen.getByLabelText('Message to the patient');
    await userEvent.type(message, 'Is Thursday possible?');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(db.find('appointment_requests', 'update')).toHaveLength(1));
    expect(message).toHaveValue('Is Thursday possible?');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('front desk screen', () => {
  const section = async (name: string) => screen.findByRole('region', { name });

  it('shows how many people are ahead of each patient', async () => {
    tables.patient_queue = [queued('q1', 1, null), queued('q2', 2, null), queued('q3', 3, null)];
    show(<ReceptionistDashboard />);
    const queue = await section('Queue');
    expect(await within(queue).findByText('Next')).toBeInTheDocument();
    expect(within(queue).getByText('1 ahead')).toBeInTheDocument();
    expect(within(queue).getByText('2 ahead')).toBeInTheDocument();
  });

  it('opens check-in on the patient of the row', async () => {
    tables.appointments = [
      {
        id: 'a1',
        patient_id: 'p1',
        patient: raju,
        doctor,
        status: 'scheduled',
        priority: 'normal',
        scheduled_date: '2026-12-30',
        scheduled_time: '10:00:00',
        reason_for_visit: 'Knee pain',
      },
    ];
    tables.patients = [raju];
    show(<ReceptionistDashboard />);
    await userEvent.click(await screen.findByRole('button', { name: /^Check in ?Raju$/ }));
    expect(await screen.findByRole('dialog', { name: 'Check in Raju' })).toBeInTheDocument();
  });

  it('never shows a figure that failed to load as 0', async () => {
    fails = (call) => call.table === 'payments' || call.table === 'patient_queue';
    show(<ReceptionistDashboard />);
    const figures = await section('Today in figures');
    expect(await within(figures).findByRole('alert')).toHaveTextContent("today's figures");
    expect(within(figures).queryByText('0')).not.toBeInTheDocument();
    expect(within(figures).queryByText('₹0')).not.toBeInTheDocument();
    expect(await within(await section('Queue')).findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Nobody is in the queue.')).not.toBeInTheDocument();
  });

  it('counts money and visits of the local day', async () => {
    show(<ReceptionistDashboard />);
    await waitFor(() => expect(db.find('payments', 'select').length).toBeGreaterThan(0));
    expect(db.find('payments', 'select')[0].filters).toContainEqual([
      'gte',
      'payment_date',
      '2026-12-29T18:30:00.000Z',
    ]);
  });
});
