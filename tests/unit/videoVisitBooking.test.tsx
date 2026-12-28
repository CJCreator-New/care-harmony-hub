import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScheduleAppointmentModal } from '@/components/appointments/ScheduleAppointmentModal';
import PatientAppointmentsPage from '@/pages/patient/PatientAppointmentsPage';
import TelemedicinePage from '@/pages/telemedicine/TelemedicinePage';
import type { UserRole } from '@/types/auth';
import type { RecordedCall } from '../../src/test/frontdesk/recordingSupabase';
import { createMockAuthContext } from '../../src/test/mocks/auth';
import { schemaProblems } from '../support/schema';

const db = await vi.hoisted(async () =>
  (await import('../../src/test/frontdesk/recordingSupabase')).recordingSupabase()
);
const signedIn = vi.hoisted(() => ({ role: 'receptionist' }));
const calls = vi.hoisted(() => ({ listeningFor: [] as string[] }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    ...db.client,
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u-raju' } } } }) },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => {
    const role = signedIn.role as UserRole;
    return createMockAuthContext({ roles: [role], primaryRole: role });
  },
}));
vi.mock('@/hooks/useActivityLog', () => ({ useActivityLog: () => ({ logActivity: vi.fn() }) }));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
// The call itself has its own tests: videoCall.test.tsx.
vi.mock('@/components/telemedicine/VideoCallModal', () => ({ VideoCallModal: () => null }));
vi.mock('@/components/telemedicine/PatientVideoCallModal', () => ({
  PatientVideoCallModal: ({ appointmentId }: { appointmentId: string }) => {
    calls.listeningFor.push(appointmentId);
    return null;
  },
}));

const patient = {
  id: 'p1',
  first_name: 'Raju',
  last_name: 'Nair',
  mrn: 'MRN-1',
  phone: '98400 12345',
  date_of_birth: '1986-07-01',
  gender: 'male',
};
const doctor = { id: 'dr-1', user_id: 'u-dr', first_name: 'Ananya', last_name: 'Iyer' };

let tables: Record<string, object[]>;
const answer = (call: RecordedCall) => {
  if (call.operation === 'insert') return { data: { id: 'new', ...call.payload } };
  const rows = tables[call.table] ?? [];
  const isSingle = call.filters.some(([method]) => /single/i.test(method));
  if (call.operation === 'update') return { data: isSingle ? { id: 'x' } : null };
  return { data: isSingle ? (rows[0] ?? null) : rows, count: rows.length };
};
const show = (children: ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  );

/** Books through the real dialog, and gives back the visit as the database now holds it. */
async function book(props: object, choose?: () => Promise<void>) {
  const { unmount } = show(
    <ScheduleAppointmentModal open onOpenChange={() => undefined} patient={patient} {...props} />
  );
  await choose?.();
  await userEvent.click(await screen.findByRole('radio', { name: '09:30' }));
  await userEvent.click(screen.getByRole('button', { name: 'Book appointment' }));
  await waitFor(() => expect(db.find('appointments', 'insert')).toHaveLength(1));
  const payload = db.find('appointments', 'insert')[0].payload!;
  expect(schemaProblems('appointments', payload, 'insert')).toEqual([]);
  unmount();
  return { id: 'visit-1', status: 'scheduled', ...payload, patient, doctor };
}

const request = {
  id: 'r1',
  patient_id: 'p1',
  doctor_id: 'dr-1',
  status: 'pending',
  preferred_date: '2026-12-31',
  preferred_time: null,
  alternate_date: null,
  alternate_time: null,
  appointment_type: 'Telemedicine',
  reason_for_visit: 'Headache',
};

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Kolkata');
  vi.useFakeTimers({ now: new Date('2026-12-30T03:30:00Z'), toFake: ['Date'] });
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => {};
  db.reset();
  db.respond(answer);
  signedIn.role = 'receptionist';
  calls.listeningFor = [];
  tables = {
    user_roles: [{ user_id: 'u-dr' }],
    profiles: [doctor],
    patients: [patient],
    appointment_requests: [request],
    doctor_availability: [
      { start_time: '09:00:00', end_time: '10:00:00', slot_duration_minutes: 15 },
    ],
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('a video visit', () => {
  it('that the front desk books is on the Telemedicine page of the doctor', async () => {
    const visit = await book(
      { request: { ...request, appointment_type: 'consultation' } },
      async () => {
        await userEvent.click(screen.getByRole('button', { name: 'More details' }));
        screen.getByRole('combobox', { name: 'Kind of visit' }).focus();
        await userEvent.keyboard('{Enter}');
        await userEvent.click(screen.getByRole('option', { name: 'Telemedicine' }));
      }
    );
    signedIn.role = 'doctor';
    tables.appointments = [visit];
    show(<TelemedicinePage />);
    expect(await screen.findAllByText('Raju Nair')).not.toHaveLength(0);
    expect(screen.getAllByRole('button', { name: /^Call\s?Raju Nair$/ })[0]).toBeEnabled();
  });

  it('that the patient asked for stays one when it is booked, and is in My appointments', async () => {
    const visit = await book({ request });
    signedIn.role = 'patient';
    tables.appointments = [visit];
    show(<PatientAppointmentsPage />);
    const row = (await screen.findByText(/^telemedicine/i)).closest('li')!;
    expect(within(row).getByText(/31 Dec 2026/)).toHaveTextContent('09:30');
    // This page is where the call reaches the patient.
    expect(calls.listeningFor).toContain('visit-1');
  });

  it('is one choice in the list, whether the patient or the desk named it', async () => {
    show(
      <ScheduleAppointmentModal
        open
        onOpenChange={() => undefined}
        patient={patient}
        request={request}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'More details' }));
    const kind = screen.getByRole('combobox', { name: 'Kind of visit' });
    expect(kind).toHaveTextContent('Telemedicine');
    kind.focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getAllByRole('option', { name: /telemedicine/i })).toHaveLength(1);
  });
});
