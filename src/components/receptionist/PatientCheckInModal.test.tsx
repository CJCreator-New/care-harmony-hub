import type { ComponentProps, ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecordedCall } from '@/test/frontdesk/recordingSupabase';
import { createMockAuthContext } from '@/test/mocks/auth';
import { localDay } from '@/lib/hooks/appointments';
import { schemaProblems } from '../../../tests/support/schema';
import { PatientCheckInModal } from './PatientCheckInModal';

const db = await vi.hoisted(async () =>
  (await import('@/test/frontdesk/recordingSupabase')).recordingSupabase()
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

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const raju = {
  id: 'p1',
  first_name: 'Raju',
  last_name: '',
  mrn: 'MRN-7',
  date_of_birth: '1986-07-01',
  gender: 'male',
  phone: '98400 12345',
  notes: 'Date of birth estimated from age (40 years on 17 Mar 2026).',
};
const visit = {
  id: 'a1',
  patient_id: 'p1',
  status: 'scheduled',
  priority: 'normal',
  doctor_id: 'dr-1',
  scheduled_date: localDay(),
  scheduled_time: '10:30:00',
  reason_for_visit: 'Knee pain',
  doctor: { id: 'dr-1', first_name: 'Meera', last_name: 'Nair' },
};

let onFile: object[];
let today: object[];
let fails: (call: RecordedCall) => boolean;

const answer = (call: RecordedCall) => {
  const isSingle = call.filters.some(([method]) => /single/i.test(method));
  if (fails(call)) return { error: { message: 'The server did not answer.' } };
  if (call.operation === 'update') return { data: { id: 'saved' } };
  if (call.table === 'patients') {
    if (call.operation === 'insert') return { data: { id: 'p-new', ...call.payload } };
    if (call.operation === 'select') return { data: isSingle ? onFile[0] : onFile };
  }
  if (call.table === 'appointments' && call.operation === 'select')
    return { data: isSingle ? today[0] : today };
  if (call.table === 'patient_queue') {
    if (call.operation === 'insert') return { data: { id: 'q1', ...call.payload } };
    return { data: isSingle ? null : [] };
  }
  return undefined;
};

beforeEach(() => {
  db.reset();
  onFile = [raju];
  today = [];
  fails = () => false;
  db.respond(answer);
  db.respondRpc((name) => ({ data: name === 'generate_mrn' ? 'MRN-8' : 7 }));
  triggerWorkflow.mockReset().mockResolvedValue({ told: 2 });
});

const open = (props: Partial<ComponentProps<typeof PatientCheckInModal>> = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<PatientCheckInModal open onOpenChange={() => {}} {...props} />, { wrapper });
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const confirmIdentity = async () =>
  fireEvent.click(await screen.findByLabelText(/gave this name and age/));

const everyWriteFitsTheLiveSchema = () =>
  expect(
    db.calls
      .filter((call) => call.payload)
      .flatMap((call) =>
        schemaProblems(call.table, call.payload!, call.operation === 'insert' ? 'insert' : 'update')
      )
  ).toEqual([]);

describe('checking in a patient who is on file', () => {
  it('opens on the patient and on the appointment they have today', async () => {
    today = [visit];
    open({ patientId: 'p1' });
    expect(await screen.findByRole('heading', { name: 'Check in Raju' })).toBeInTheDocument();
    expect(screen.getByText(/estimated from the age given/)).toBeInTheDocument();
    expect(
      await screen.findByRole('radio', { name: /10:30 with Dr Meera Nair: Knee pain/ })
    ).toBeChecked();

    await confirmIdentity();
    press('Check in');

    expect(
      await screen.findByRole('heading', { name: 'Raju is in the queue' })
    ).toBeInTheDocument();
    expect(screen.getByText('#7')).toBeInTheDocument();
    expect(db.find('patient_queue', 'insert')[0].payload).toMatchObject({ appointment_id: 'a1' });
    expect(db.find('appointments', 'update')[0].payload).toMatchObject({ status: 'checked_in' });
    everyWriteFitsTheLiveSchema();
  });

  it('asks to confirm who it is before it saves anything', async () => {
    open({ patientId: 'p1' });
    await screen.findByLabelText(/gave this name and age/);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check in' })).toBeEnabled());
    press('Check in');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Ask for the full name/);
    expect(db.find('patient_queue', 'insert')).toHaveLength(0);
  });

  it('never says a failed check-in is done, and keeps what was entered', async () => {
    fails = (call) => call.table === 'patient_queue' && call.operation === 'insert';
    open({ patientId: 'p1' });
    await confirmIdentity();
    fireEvent.click(screen.getByLabelText(/Fever with cough or rash/));
    type(/What you see/, 'Measles rash');
    press('Check in');

    expect(await screen.findByText('Check-in did not finish')).toBeInTheDocument();
    expect(screen.queryByText(/is in the queue/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/What you see/)).toHaveValue('Measles rash');

    fails = () => false;
    press('Try again');
    expect(await screen.findByText('Raju is in the queue')).toBeInTheDocument();
    expect(db.find('patient_queue', 'insert').at(-1)!.payload).toMatchObject({
      priority: 'urgent',
      notes: '[ISOLATION REQUIRED] Measles rash',
    });
  });

  it("does not guess that nobody is booked when today's list did not load", async () => {
    fails = (call) => call.table === 'appointments';
    open({ patientId: 'p1' });
    await confirmIdentity();
    expect(await screen.findByText(/today's appointments/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check in' })).toBeDisabled();
  });

  it('says so when no nurse was told', async () => {
    triggerWorkflow.mockResolvedValue({ told: 0 });
    open({ patientId: 'p1' });
    await confirmIdentity();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check in' })).toBeEnabled());
    press('Check in');
    expect(await screen.findByText('No nurse has been told')).toBeInTheDocument();
  });

  it('offers the photo ID tick only where the database can keep it', async () => {
    const { unmount } = open({ patientId: 'p1' });
    await screen.findByLabelText(/gave this name and age/);
    expect(screen.queryByLabelText(/photo ID/)).not.toBeInTheDocument();
    unmount();

    onFile = [{ ...raju, is_identity_verified: false }];
    open({ patientId: 'p1' });
    await confirmIdentity();
    fireEvent.click(screen.getByLabelText(/seen a photo ID/));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Check in' })).toBeEnabled());
    press('Check in');
    await screen.findByText('Raju is in the queue');
    expect(db.find('patients', 'update')[0].payload).toMatchObject({ is_identity_verified: true });
    everyWriteFitsTheLiveSchema();
  });
});

describe('a walk-in', () => {
  it('shows the age, sex and last digits that tell two people with one name apart', async () => {
    open();
    type(/Search patients/, 'Raju');
    const row = await screen.findByRole('button', { name: /^Raju/ });
    expect(row).toHaveTextContent(/MRN-7, \d+ y, male, phone ends 2345/);
    fireEvent.click(row);
    expect(await screen.findByRole('heading', { name: 'Check in Raju' })).toBeInTheDocument();
  });

  it('carries the typed name into registration, also when someone else has that name', async () => {
    open();
    type(/Search patients/, 'Raju Singh');
    fireEvent.click(await screen.findByRole('button', { name: /Register a new patient/ }));
    expect(screen.getByLabelText(/First name/)).toHaveValue('Raju');
    expect(screen.getByLabelText(/Last name/)).toHaveValue('Singh');
  });
});

describe('registering', () => {
  const fillIn = () => {
    type(/First name/, 'Kavya');
    type(/^Age/, '40');
    fireEvent.click(screen.getByRole('radio', { name: 'Female' }));
    type(/Reason for visit/, 'Fever');
  };

  it('asks for the sex and the age, and does not fill them in', async () => {
    onFile = [];
    open({ start: 'register' });
    type(/First name/, 'Kavya');
    press('Register and add to queue');
    expect(await screen.findByText('Choose one')).toBeInTheDocument();
    expect(screen.getByText(/Enter the age as a number/)).toBeInTheDocument();
    expect(db.find('patients', 'insert')).toHaveLength(0);
  });

  it('saves the patient as entered and puts them in the queue with the reason', async () => {
    onFile = [];
    open({ start: 'register' });
    fillIn();
    press('Register and add to queue');
    expect(await screen.findByText('Kavya is in the queue')).toBeInTheDocument();
    expect(db.find('patients', 'insert')[0].payload).toMatchObject({
      first_name: 'Kavya',
      last_name: '',
      gender: 'female',
      date_of_birth: expect.stringMatching(/^\d{4}-07-01$/),
      notes: expect.stringMatching(/^Date of birth estimated from age/),
      mrn: 'MRN-8',
    });
    expect(db.find('patient_queue', 'insert')[0].payload).toMatchObject({
      patient_id: 'p-new',
      notes: 'Fever',
    });
    everyWriteFitsTheLiveSchema();
  });

  it('shows a similar person on file, and lets the desk choose either way', async () => {
    onFile = [{ ...raju, first_name: 'Kavya', last_name: 'Rao' }];
    const { unmount } = open({ start: 'register' });
    fillIn();
    press('Register and add to queue');
    const list = await screen.findByRole('list', { name: /People on file/ });
    expect(db.find('patients', 'insert')).toHaveLength(0);
    fireEvent.click(within(list).getByRole('button', { name: /Kavya Rao/ }));
    expect(await screen.findByRole('heading', { name: 'Check in Kavya Rao' })).toBeInTheDocument();
    unmount();

    open({ start: 'register' });
    fillIn();
    press('Register and add to queue');
    fireEvent.click(await screen.findByRole('button', { name: 'New person, add to queue' }));
    expect(await screen.findByText('Kavya is in the queue')).toBeInTheDocument();
    expect(db.find('patients', 'insert')).toHaveLength(1);
  });

  it('keeps the form when the record is not saved', async () => {
    onFile = [];
    fails = (call) => call.table === 'patients' && call.operation === 'insert';
    open({ start: 'register' });
    fillIn();
    press('Register and add to queue');
    expect(await screen.findByText('The patient was not registered')).toBeInTheDocument();
    expect(screen.getByLabelText(/First name/)).toHaveValue('Kavya');
  });

  it('does not register the person twice when only the queue failed', async () => {
    onFile = [];
    fails = (call) => call.table === 'patient_queue' && call.operation === 'insert';
    open({ start: 'register' });
    fillIn();
    press('Register and add to queue');
    expect(
      await screen.findByText(/is registered as MRN-8, but is not in the queue/)
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Reason for visit/)).toHaveValue('Fever');

    fails = () => false;
    await confirmIdentity();
    press('Try again');
    expect(await screen.findByText('Kavya is in the queue')).toBeInTheDocument();
    expect(db.find('patients', 'insert')).toHaveLength(1);
  });

  it('can register without the queue, and offers to book', async () => {
    onFile = [];
    const onBook = vi.fn();
    open({ start: 'register', onBook });
    fillIn();
    press('Register only');
    expect(await screen.findByText('Kavya is registered')).toBeInTheDocument();
    expect(db.find('patient_queue', 'insert')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Book appointment' }));
    expect(onBook).toHaveBeenCalledWith(expect.objectContaining({ id: 'p-new' }));
  });
});
