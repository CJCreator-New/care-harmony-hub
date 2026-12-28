import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { recordingSupabase, type Call } from './recordingSupabase';

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.client;
  },
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'nurse-1', user_id: 'u-1' }, hospital: { id: 'h-1' } }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import { HandoversForMe } from '@/components/nurse/HandoversForMe';
import { endingShift } from '@/hooks/useShiftHandover';

const asha = { id: 'p-1', first_name: 'Asha', last_name: 'Rao' };
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const dose = (over: Record<string, unknown>) => ({
  id: 'd',
  prescription_id: 'rx-1',
  prescription_item_id: 'item-1',
  medication_name: 'Furosemide',
  dosage: '40 mg',
  status: 'held',
  notes: 'SBP 84',
  administered_at: ago(60),
  patient: asha,
  ...over,
});

let rows: Record<string, unknown>;
let errors: Record<string, unknown>;
let fake: ReturnType<typeof recordingSupabase>;
let queryClient: QueryClient;
const answer = (call: Call) => {
  const error = errors[`${call.table}.${call.operation}`];
  if (error) return { error };
  return {
    data: rows[`${call.table}.${call.operation}`] ?? (call.operation === 'select' ? [] : null),
  };
};
const reads = (table: string) =>
  fake.calls.filter((call) => call.table === table && call.operation === 'select').length;

const show = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <HandoversForMe />
    </QueryClientProvider>
  );
const openForm = async () => {
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Hand over my shift' }));
  return screen.findByLabelText('General notes');
};
const chooseNurse = async () => {
  fireEvent.click(screen.getByRole('combobox', { name: /Receiving nurse/ }));
  fireEvent.click(await screen.findByRole('option', { name: /Meera Iyer/ }));
};

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  errors = {};
  rows = {
    'user_roles.select': [{ user_id: 'u-1' }, { user_id: 'u-2' }],
    'profiles.select': [
      { id: 'nurse-1', first_name: 'Nina', last_name: 'Das' },
      { id: 'nurse-2', first_name: 'Meera', last_name: 'Iyer' },
    ],
  };
  fake = recordingSupabase(answer);
  db.client = fake.client;
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

describe('which shift is ending', () => {
  it.each([
    [new Date(2026, 11, 28, 15, 10), 'day', '2026-12-28'],
    [new Date(2026, 11, 28, 23, 5), 'evening', '2026-12-28'],
    [new Date(2026, 11, 28, 7, 20), 'night', '2026-12-27'],
    [new Date(2026, 11, 28, 2, 0), 'night', '2026-12-27'],
  ])('%s: %s of %s', (now, type, date) => {
    expect(endingShift(now)).toEqual({ type, date });
  });
});

describe('handing over', () => {
  it('starts from open tasks, held doses and critical results nobody has acknowledged', async () => {
    rows['task_assignments.select'] = [
      { title: 'Repeat blood sugar', due_date: null, patient: asha },
    ];
    rows['medication_administrations.select'] = [
      dose({}),
      dose({
        id: 'later',
        prescription_item_id: 'item-2',
        medication_name: 'Metoprolol',
        status: 'given',
        administered_at: ago(10),
      }),
      dose({
        id: 'held-first',
        prescription_item_id: 'item-2',
        medication_name: 'Metoprolol',
        administered_at: ago(90),
      }),
    ];
    rows['lab_orders.select'] = [
      { test_name: 'Serum potassium', results: {}, patient: asha },
      {
        test_name: 'Haemoglobin',
        results: { acknowledgment: { verbalReadBackConfirmed: true } },
        patient: { id: 'p-2', first_name: 'Bela', last_name: 'Shah' },
      },
    ];
    await openForm();
    expect(screen.getByText('Repeat blood sugar for Asha Rao')).toBeInTheDocument();
    expect(screen.getByText(/^Held dose: Furosemide 40 mg, Asha Rao/)).toBeInTheDocument();
    expect(screen.queryByText(/Metoprolol/)).toBeNull();
    expect(screen.getByLabelText('Asha Rao')).toHaveValue(
      'Critical result not acknowledged yet: Serum potassium'
    );
    expect(screen.queryByLabelText('Bela Shah')).toBeNull();
  });

  it('never overwrites what was typed when the queue or anything else refreshes', async () => {
    const notes = await openForm();
    fireEvent.change(notes, { target: { value: 'Bed 4 needs a new cannula' } });
    const before = reads('patient_queue');
    rows['patient_queue.select'] = [
      { queue_number: 4, priority: 'urgent', status: 'waiting', patient: asha },
    ];
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['queue'] });
      window.dispatchEvent(new Event('focus'));
    });
    expect(notes).toHaveValue('Bed 4 needs a new cannula');
    expect(reads('patient_queue')).toBe(before);
  });

  it('says what could not be read, and does not call it nothing', async () => {
    errors['medication_administrations.select'] = { message: 'down' };
    await openForm();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not load held doses. Add them yourself.'
    );
  });

  it('saves live columns, and a task that was typed but not added', async () => {
    rows['patient_queue.select'] = [
      { queue_number: 4, priority: 'urgent', status: 'waiting', patient: asha },
    ];
    const notes = await openForm();
    fireEvent.change(notes, { target: { value: 'Quiet night' } });
    fireEvent.change(screen.getByLabelText('Add something to do'), {
      target: { value: 'Change dressing, bed 2' },
    });
    await chooseNurse();
    fireEvent.click(screen.getByRole('button', { name: 'Save handover' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(fake.written('shift_handovers')).toMatchObject([
      {
        outgoing_nurse_id: 'nurse-1',
        incoming_nurse_id: 'nurse-2',
        hospital_id: 'h-1',
        status: 'pending',
        notes: 'Quiet night',
        pending_tasks: ['Change dressing, bed 2'],
        critical_patients: [
          { patient_id: 'p-1', patient_name: 'Asha Rao', notes: 'Urgent, token #4, waiting' },
        ],
      },
    ]);
    expect(fake.refusedWrites()).toEqual([]);
  });

  it('keeps the notes and says so when the save fails, and needs a receiving nurse', async () => {
    const notes = await openForm();
    fireEvent.change(notes, { target: { value: 'Quiet night' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save handover' }));
    expect(screen.getByText('Choose the receiving nurse.')).toBeInTheDocument();
    expect(fake.written('shift_handovers')).toEqual([]);
    await chooseNurse();
    errors['shift_handovers.insert'] = { message: 'down' };
    fireEvent.click(screen.getByRole('button', { name: 'Save handover' }));
    expect(await screen.findByText(/^Not saved. Your notes are still here/)).toBeInTheDocument();
    expect(notes).toHaveValue('Quiet night');
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe('taking over', () => {
  const handover = {
    id: 'ho-1',
    shift_date: '2026-12-27',
    shift_type: 'night',
    created_at: ago(20),
    notes: 'Quiet night',
    pending_tasks: ['Change dressing, bed 2'],
    critical_patients: [{ patient_id: 'p-1', patient_name: 'Asha Rao', notes: 'Watch BP' }],
    outgoing: { first_name: 'Meera', last_name: 'Iyer' },
  };
  const read = async () => {
    rows['shift_handovers.select'] = [handover];
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Read handover' }));
  };

  it('asks only for handovers to this nurse and shows who wrote them and everything in them', async () => {
    await read();
    const filters = fake.calls.find((call) => call.table === 'shift_handovers')!.filters;
    expect(filters).toContainEqual(['eq', 'incoming_nurse_id', 'nurse-1']);
    for (const text of ['Watch BP', 'Change dressing, bed 2', 'Quiet night', 'Asha Rao'])
      expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /From Meera Iyer/ })).toBeInTheDocument();
  });

  it('says "acknowledged" only when the database changed a row', async () => {
    await read();
    const press = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Acknowledge handover' }));
    rows['shift_handovers.update'] = [];
    press();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    rows['shift_handovers.update'] = [{ id: 'ho-1' }];
    press();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(fake.refusedWrites()).toEqual([]);
  });

  it('does not say "no handover" while loading or after a failed read', async () => {
    errors['shift_handovers.select'] = { message: 'down' };
    show();
    expect(screen.queryByText(/No handover/)).toBeNull();
    expect(await screen.findByText(/Could not load the handovers for you/)).toBeInTheDocument();
    expect(screen.queryByText(/No handover/)).toBeNull();
  });
});
