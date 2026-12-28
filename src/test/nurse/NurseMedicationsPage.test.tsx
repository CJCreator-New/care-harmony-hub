import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { format } from 'date-fns';
import { recordingSupabase, type Call } from './recordingSupabase';

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.client;
  },
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u-1' },
    profile: { id: 'nurse-1', user_id: 'u-1' },
    hospital: { id: 'h-1' },
  }),
}));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import NurseMedicationsPage from '@/pages/nurse/NurseMedicationsPage';

const person = (id: string, first: string, allergies: string[] = []) => ({
  id,
  first_name: first,
  last_name: 'Rao',
  mrn: `MRN-${id}`,
  date_of_birth: '1980-01-01',
  gender: 'female',
  allergies,
});
const line = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  medication_name: 'Amoxicillin 500 mg',
  dosage: '1 capsule',
  frequency: 'Twice a day',
  duration: '5 days',
  instructions: null,
  ...over,
});
const prescriber = { user_id: 'doctor-user', first_name: 'Vikram', last_name: 'Shah' };
const rx = (id: string, patient: ReturnType<typeof person>, ...items: unknown[]) => ({
  id,
  patient,
  prescriber,
  items,
});
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const record = (over: Record<string, unknown>) => ({
  id: 'a-1',
  patient_id: 'asha',
  prescription_id: 'rx-1',
  prescription_item_id: 'item-1',
  medication_name: 'Amoxicillin 500 mg',
  dosage: '1 capsule',
  route: 'Oral (PO)',
  status: 'given',
  administered_at: ago(60),
  notes: null,
  patient: person('asha', 'Asha'),
  nurse: { first_name: 'Nina', last_name: 'Das' },
  ...over,
});

const asha = person('asha', 'Asha', ['Latex']);
const world = {
  prescriptions: [] as unknown[],
  administrations: [] as unknown[],
  errors: {} as Record<string, unknown>,
};
let fake: ReturnType<typeof recordingSupabase>;
const answer = (call: Call) => {
  const error = world.errors[`${call.table}.${call.operation}`];
  if (error) return { error };
  if (call.operation !== 'select') return {};
  const one = call.filters.find(([method, column]) => method === 'eq' && column === 'patient_id');
  if (call.table === 'prescriptions')
    return {
      data: (world.prescriptions as ReturnType<typeof rx>[]).filter(
        (row) => !one || row.patient.id === one[2]
      ),
    };
  if (call.table === 'medication_administrations') return { data: world.administrations };
  if (call.table === 'user_roles') return { data: [{ user_id: 'u-1' }, { user_id: 'u-2' }] };
  if (call.table === 'profiles')
    return {
      data: [
        { id: 'nurse-1', first_name: 'Nina', last_name: 'Das' },
        { id: 'nurse-2', first_name: 'Meera', last_name: 'Iyer' },
      ],
    };
  if (call.table === 'patients') return { data: asha };
  return {};
};

const open = async (path = '/hospital/nurse/medications') => {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <NurseMedicationsPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await waitFor(() =>
    expect(screen.queryByRole('status', { name: 'Loading medicine orders' })).toBeNull()
  );
};
const tab = (name: RegExp) =>
  fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0, ctrlKey: false });
const press = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const tick = (name: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }));
const choose = async (label: RegExp, option: string) => {
  await waitFor(() => expect(screen.getByRole('combobox', { name: label })).toBeEnabled());
  fireEvent.keyDown(screen.getByRole('combobox', { name: label }), { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: option }));
};
const scan = (code: string) => {
  type(/Scan the wristband/, code);
  fireEvent.keyDown(screen.getByLabelText(/Scan the wristband/), { key: 'Enter' });
};
const doses = () => fake.written('medication_administrations');

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  world.prescriptions = [rx('rx-1', asha, line('item-1'))];
  world.administrations = [];
  world.errors = {};
  fake = recordingSupabase(answer);
  db.client = fake.client;
});

describe('which medicines are listed', () => {
  it('shows allergies beside each patient and never makes up a medicine', async () => {
    world.prescriptions = [
      rx('rx-1', asha, line('item-1')),
      rx('rx-2', person('bela', 'Bela')),
      rx('rx-3', person('chitra', 'Chitra'), line('item-3', { medication_name: 'Cefixime' })),
    ];
    await open();
    expect(screen.getByText('Allergies: Latex')).toBeInTheDocument();
    expect(screen.getByText('No allergies on record. Ask the patient.')).toBeInTheDocument();
    expect(screen.queryByText(/Standard/)).toBeNull();
    expect(screen.getByText(/1 prescription came without its medicines/)).toBeInTheDocument();
  });

  it('asks for prescriptions that the pharmacist has checked, "verified" included', async () => {
    await open();
    const [, , statuses] = fake.calls
      .find((call) => call.table === 'prescriptions')!
      .filters.find(([method]) => method === 'in')!;
    expect(statuses).toEqual(expect.arrayContaining(['verified', 'dispensed']));
  });

  it('opens only the patient from the link, and all patients on request', async () => {
    world.prescriptions.push(rx('rx-2', person('bela', 'Bela'), line('item-2')));
    await open('/hospital/nurse/medications?patient=asha');
    expect(screen.getByRole('heading', { name: 'Asha Rao' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Bela Rao' })).toBeNull();
    expect(screen.getByText('Asha Rao only: 1 scheduled dose to give')).toBeInTheDocument();
    press('Show all patients');
    expect(await screen.findByRole('heading', { name: 'Bela Rao' })).toBeInTheDocument();
  });

  it.each(['When needed', 'SOS', 'q6h PRN'])(
    'lists "%s" as an as-needed dose',
    async (frequency) => {
      world.prescriptions = [rx('rx-1', asha, line('item-1', { frequency }))];
      await open();
      expect(screen.getByText('No scheduled medicines')).toBeInTheDocument();
      tab(/^PRN/);
      expect(await screen.findByRole('button', { name: /^Give PRN dose/ })).toBeInTheDocument();
    }
  );

  it('pauses giving when the doses already given did not load', async () => {
    world.errors['medication_administrations.select'] = { message: 'down' };
    await open();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'no dose can be given here until they load'
    );
    expect(screen.getByText('Amoxicillin 500 mg')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Give/ })).toBeNull();
  });
});

describe('giving a dose', () => {
  const fourRights = () =>
    ['Right Drug', 'Right Dose', 'Right Route', 'Right Time'].forEach((name) =>
      tick(new RegExp(name))
    );

  it('saves the prescription, its line, the dose and the medicine, in live columns', async () => {
    await open();
    press(/^Give: Amoxicillin/);
    scan('mrn-asha ');
    fourRights();
    press('Record as given');
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(doses()).toMatchObject([
      {
        hospital_id: 'h-1',
        patient_id: 'asha',
        prescription_id: 'rx-1',
        prescription_item_id: 'item-1',
        medication_name: 'Amoxicillin 500 mg',
        dosage: '1 capsule',
        route: 'Oral (PO)',
        administered_by: 'nurse-1',
        status: 'given',
      },
    ]);
    expect(fake.refusedWrites()).toEqual([]);
  });

  it('waits for a name when the record has an allergy to the medicine, and saves both', async () => {
    const allergic = person('asha', 'Asha', ['Latex', 'Penicillin']);
    world.prescriptions = [rx('rx-1', allergic, line('item-1'))];
    await open();
    press(/^Give: Amoxicillin/);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Do not give this yet. The record has an allergy to Penicillin.'
    );
    scan('mrn-asha ');
    fourRights();
    expect(screen.getByRole('button', { name: 'Record as given' })).toBeDisabled();
    expect(screen.getByText(/Still needed: who confirmed it despite the allergy/)).toBeVisible();
    type(/Who confirmed that it can be given/, 'Dr Shah');
    press('Record as given');
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(doses()).toMatchObject([
      { notes: 'Allergy on record: Penicillin. Given after Dr Shah confirmed it.' },
    ]);
  });

  it('a matching code ticks only the right patient; a wrong code blocks the dose', async () => {
    await open();
    press(/^Give: Amoxicillin/);
    const right = (name: string) => screen.getByRole('checkbox', { name: new RegExp(name) });
    for (const name of ['Patient', 'Drug', 'Dose', 'Route', 'Time'])
      expect(right(`Right ${name}`)).not.toBeChecked();
    expect(right('Right Patient')).toBeDisabled();

    fourRights();
    scan('MRN-bela');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Wrong patient. Do not give this medicine.'
    );
    expect(screen.getByRole('button', { name: 'Record as given' })).toBeDisabled();

    scan('MRN-asha');
    expect(right('Right Patient')).toBeChecked();
    expect(screen.getByRole('button', { name: 'Record as given' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /simulate/i })).toBeNull();
  });

  it('marks the line as given until the next dose is due', async () => {
    world.administrations = [record({})];
    await open();
    expect(screen.getByRole('heading', { name: 'Given, not due yet' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Give:/ })).toBeNull();
  });

  it('refuses a dose that another nurse recorded a minute ago', async () => {
    await open();
    press(/^Give: Amoxicillin/);
    scan('MRN-asha');
    fourRights();
    world.administrations = [record({ administered_at: ago(1) })];
    press('Record as given');
    expect(
      await screen.findByText(/Not recorded. This dose was given already/)
    ).toBeInTheDocument();
    expect(doses()).toEqual([]);
  });

  it('records nothing when that check cannot be made, and keeps what was typed', async () => {
    await open();
    press(/^Give: Amoxicillin/);
    scan('MRN-asha');
    fourRights();
    type(/Remarks/, 'Took it with food');
    world.errors['medication_administrations.select'] = { message: 'down' };
    press('Record as given');
    expect(
      await screen.findByText(/could not check whether this dose was given/)
    ).toBeInTheDocument();
    expect(doses()).toEqual([]);
    expect(screen.getByLabelText(/Remarks/)).toHaveValue('Took it with food');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('saves again under the same id after a failed save', async () => {
    await open();
    press(/^Give: Amoxicillin/);
    scan('MRN-asha');
    fourRights();
    world.errors['medication_administrations.insert'] = { message: 'network' };
    press('Record as given');
    expect(
      await screen.findByText(/Not recorded. Your entries are still here/)
    ).toBeInTheDocument();
    world.errors = {};
    press('Record as given');
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const [first, second] = doses();
    expect(second.id).toBe(first.id);
  });

  it('says so when the database refuses it because a colleague was a moment faster', async () => {
    await open();
    press(/^Give: Amoxicillin/);
    scan('MRN-asha');
    fourRights();
    world.errors['medication_administrations.insert'] = { code: '23P01', message: 'refused' };
    press('Record as given');
    expect(await screen.findByText(/A colleague recorded this dose a moment ago/)).toBeVisible();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('a high-alert dose needs the glucose and a second nurse, and saves who it was', async () => {
    world.prescriptions = [
      rx(
        'rx-1',
        asha,
        line('item-1', {
          medication_name: 'Insulin glargine',
          dosage: '10 units SC',
          frequency: 'At night',
        })
      ),
    ];
    await open();
    press(/^Give: Insulin/);
    scan('MRN-asha');
    fourRights();
    const save = () => screen.getByRole('button', { name: 'Record as given' });
    expect(save()).toBeDisabled();
    await choose(/Witnessing nurse/, 'Meera Iyer');
    expect(screen.queryByRole('option', { name: 'Nina Das' })).toBeNull();
    tick(/Witness verifies/);
    type(/Blood Glucose/, '60');
    expect(screen.getByText(/Hypoglycemia Warning/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
    tick(/Physician verbal override/);
    type(/Override rationale/, 'Dr Shah, on dextrose');
    fireEvent.click(save());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(doses()).toMatchObject([{ witness_id: 'nurse-2', route: 'Subcutaneous (SC)' }]);
    expect(doses()[0].notes).toBe(
      "Blood Glucose before the dose: 60 mg/dL. Given below the safe minimum on a doctor's verbal order: Dr Shah, on dextrose. Witness: Meera Iyer."
    );
    expect(fake.refusedWrites()).toEqual([]);
  });
});

describe('a dose that is written down later', () => {
  // One fixed moment: these tests compare clock times.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 14, 30, 20) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const fourRights = () =>
    ['Right Drug', 'Right Dose', 'Right Route', 'Right Time'].forEach((name) =>
      tick(new RegExp(name))
    );
  const clockAt = (minutes: number) => format(new Date(ago(minutes)), 'HH:mm');
  const earlier = (clock: string) => {
    fireEvent.click(screen.getByRole('radio', { name: 'Earlier' }));
    type(/Time it was given/, clock);
  };
  const save = () => screen.getByRole('button', { name: 'Record as given' });

  it('is given now unless the nurse says otherwise', async () => {
    await open();
    press(/^Give: Amoxicillin/);
    expect(screen.getByRole('radio', { name: 'Now' })).toBeChecked();
    expect(screen.queryByLabelText(/Time it was given/)).toBeNull();
    scan('MRN-asha');
    fourRights();
    fireEvent.click(save());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(Date.now() - Date.parse(String(doses()[0].administered_at))).toBeLessThan(60_000);
  });

  it('saves the time it was given', async () => {
    await open();
    press(/^Give: Amoxicillin/);
    scan('MRN-asha');
    earlier(clockAt(180));
    fourRights();
    fireEvent.click(save());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const expected = new Date(ago(180));
    expected.setSeconds(0, 0);
    expect(doses()[0].administered_at).toBe(expected.toISOString());
    expect(fake.refusedWrites()).toEqual([]);
  });

  it.each([
    ['nothing', ''],
    ['a time that has not come yet', '14:35'],
    ['more than 12 hours ago', '02:25'],
  ])('does not save %s', async (_, clock) => {
    await open();
    press(/^Give: Amoxicillin/);
    scan('MRN-asha');
    earlier(clock);
    fourRights();
    expect(save()).toBeDisabled();
    expect(screen.getByText(/Still needed: the time it was given/)).toBeInTheDocument();
    if (clock) {
      expect(screen.getByLabelText(/Time it was given/)).toBeInvalid();
      expect(screen.getByText(/last 12 hours, and not later than now/)).toBeInTheDocument();
    }
  });

  it('asks for Right Time again when the time changes', async () => {
    await open();
    press(/^Give: Amoxicillin/);
    scan('MRN-asha');
    fourRights();
    earlier(clockAt(180));
    expect(screen.getByRole('checkbox', { name: /Right Time/ })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Right Time/ })).toHaveAccessibleName(
      new RegExp(clockAt(180))
    );
    expect(screen.getByRole('checkbox', { name: /Right Drug/ })).toBeChecked();
  });

  it('is saved when it was long enough after the last dose', async () => {
    world.administrations = [record({ administered_at: ago(23 * 60) })];
    await open();
    press(/^Give: Amoxicillin/);
    scan('MRN-asha');
    earlier(clockAt(10 * 60 + 30));
    fourRights();
    fireEvent.click(save());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(doses()).toHaveLength(1);
  });

  it('is refused when it is too close to a dose on the record, with what to do', async () => {
    // Due now, but 9 hours ago it was only 3 hours after the last one.
    world.administrations = [record({ administered_at: ago(12 * 60 + 30) })];
    await open();
    press(/^Give: Amoxicillin/);
    scan('MRN-asha');
    earlier(clockAt(9 * 60));
    fourRights();
    expect(screen.getByText(/already on the record/)).toBeInTheDocument();
    expect(screen.getByText(/had both, call the doctor now/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
    expect(doses()).toEqual([]);
  });

  it('is refused when a colleague has recorded a later dose in the meantime', async () => {
    await open();
    press(/^Give: Amoxicillin/);
    scan('MRN-asha');
    earlier(clockAt(180));
    fourRights();
    world.administrations = [record({ administered_at: ago(60) })];
    fireEvent.click(save());
    expect(await screen.findByText(/Not recorded. A dose of this order is/)).toBeInTheDocument();
    expect(doses()).toEqual([]);
  });

  it('needs the witness of that time for a high-alert medicine, and saves the time with the name', async () => {
    world.prescriptions = [
      rx(
        'rx-1',
        asha,
        line('item-1', { medication_name: 'Insulin glargine', dosage: '10 units SC' })
      ),
    ];
    await open();
    press(/^Give: Insulin/);
    scan('MRN-asha');
    await choose(/Witnessing nurse/, 'Meera Iyer');
    tick(/Witness verifies/);
    const clock = clockAt(120);
    earlier(clock);
    // The tick was for a check made now, so it does not count for a dose given earlier.
    const confirmation = screen.getByRole('checkbox', {
      name: new RegExp(`witness.*${clock}`, 'i'),
    });
    expect(confirmation).not.toBeChecked();
    expect(screen.getByText(new RegExp(`before the dose at ${clock}`))).toBeInTheDocument();
    type(/Blood Glucose/, '140');
    fourRights();
    expect(save()).toBeDisabled();
    fireEvent.click(confirmation);
    fireEvent.click(save());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(doses()[0]).toMatchObject({
      witness_id: 'nurse-2',
      notes: `Blood Glucose before the dose: 140 mg/dL. Witness: Meera Iyer, at ${clock}.`,
    });
  });

  it.each([
    [180, 0, true],
    [16, 0, true],
    [14, 0, false],
  ])(
    'the history of a dose given %i and recorded %i minutes ago says when it was recorded: %s',
    async (given, recorded, isShown) => {
      world.administrations = [record({ administered_at: ago(given), created_at: ago(recorded) })];
      await open();
      tab(/^History/);
      const text = new RegExp(`recorded ${clockAt(recorded)}`);
      await screen.findAllByText(/Nina Das/);
      if (isShown) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
      else expect(screen.queryByText(text)).toBeNull();
    }
  );
});

describe('a dose that was not given', () => {
  const hold = async () => {
    await open();
    press(/^Not given: Amoxicillin/);
    await choose(/Reason/, 'Active Vomiting / Acute Aspiration Risk');
    type(/What you saw/, 'Vomited twice since 8');
    press('Record as held');
  };

  it('saves the dose as held with its dosage, and tells the prescriber', async () => {
    await hold();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(doses()).toMatchObject([
      {
        prescription_id: 'rx-1',
        prescription_item_id: 'item-1',
        dosage: '1 capsule',
        status: 'held',
        route: null,
        notes: 'Active Vomiting / Acute Aspiration Risk. Vomited twice since 8',
      },
    ]);
    expect(fake.written('notifications')).toMatchObject([
      { recipient_id: 'doctor-user', title: 'Dose held: Asha Rao', action_url: '/patients/asha' },
    ]);
    expect(toast.success.mock.calls[0][1]).toEqual({
      description: 'Dr Vikram Shah has a notice.',
    });
    expect(fake.refusedWrites()).toEqual([]);
  });

  it('says so when the notice did not go out', async () => {
    world.errors['notifications.insert'] = { message: 'refused' };
    await hold();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Dr Vikram Shah was not told. Call the doctor.'
    );
    expect(doses()).toHaveLength(1);
  });

  it('starts without a reason, and keeps the dose on the list', async () => {
    world.administrations = [record({ status: 'held', notes: 'Vomiting' })];
    await open();
    expect(screen.getByText(/^Held .*: Vomiting$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Give:/ })).toBeInTheDocument();
    press(/^Not given: Amoxicillin/);
    expect(screen.getByRole('button', { name: 'Record as held' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: /Reason/ })).toHaveTextContent('Choose the reason');
  });
});

describe('as-needed doses', () => {
  const paracetamol = line('item-1', {
    medication_name: 'Paracetamol',
    dosage: '500 mg tablet',
    frequency: 'When needed',
  });
  beforeEach(() => {
    world.prescriptions = [rx('rx-1', asha, paracetamol)];
  });

  it('asks for the reason and the score, with nothing filled in, and saves both', async () => {
    await open();
    tab(/^PRN/);
    fireEvent.click(await screen.findByRole('button', { name: /^Give PRN dose/ }));
    expect(screen.getByLabelText(/Symptom score/)).toHaveValue('');
    expect(within(screen.getByRole('dialog')).queryByText(/scheduled|remind/i)).toBeNull();
    scan('MRN-asha');
    ['Right Drug', 'Right Dose', 'Right Route', 'Right Time'].forEach((name) =>
      tick(new RegExp(name))
    );
    expect(screen.getByRole('button', { name: 'Record as given' })).toBeDisabled();
    await choose(/Why it is needed/, 'Fever');
    type(/Symptom score/, '38.6 °C');
    press('Record as given');
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(doses()).toMatchObject([
      {
        prescription_id: 'rx-1',
        prescription_item_id: 'item-1',
        dosage: '500 mg tablet',
        status: 'given',
        notes: 'PRN for: Fever. Before the dose: 38.6 °C.',
      },
    ]);
    expect(fake.refusedWrites()).toEqual([]);
  });

  it('offers a reassessment, saves it as its own record, and then stops asking', async () => {
    const given = record({ medication_name: 'Paracetamol', notes: 'PRN for: Fever.' });
    world.administrations = [given];
    await open();
    tab(/^PRN/);
    fireEvent.click(await screen.findByRole('button', { name: /^Reassess Paracetamol/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Save reassessment' })).toBeDisabled();
    type(/Symptom score now/, '37.2 °C');
    await choose(/Response/, 'Effective: clear relief');
    world.administrations = [
      record({
        id: 'a-2',
        medication_name: 'Paracetamol',
        status: 'reassessed',
        administered_at: ago(0),
      }),
      given,
    ];
    press('Save reassessment');
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(fake.written('medication_administrations', 'update')).toEqual([]);
    expect(doses()).toMatchObject([{ status: 'reassessed', prescription_item_id: 'item-1' }]);
    expect(doses()[0].notes).toContain('37.2 °C. Effective: clear relief.');
    expect(fake.refusedWrites()).toEqual([]);
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Reassess/ })).toBeNull());
  });
});
