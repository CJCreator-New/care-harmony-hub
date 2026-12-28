import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { recordingSupabase, type Call, type Reply } from './recordingSupabase';

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.client;
  },
}));
const who = vi.hoisted(() => ({ role: 'nurse' }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u-1' },
    profile: { id: 'nurse-1', user_id: 'u-1' },
    hospital: { id: 'h-1' },
    roles: [who.role],
    primaryRole: who.role,
  }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import { EditPatientModal } from '@/components/patients/EditPatientModal';
import type { Patient } from '@/lib/hooks/patients';

const patient = {
  id: 'p-1',
  hospital_id: 'h-1',
  mrn: 'MRN-1',
  first_name: 'Asha',
  last_name: 'Rao',
  date_of_birth: '1980-01-01',
  gender: 'female',
  phone: null,
  email: null,
  allergies: ['Penicillin', 'Latex'],
  current_medications: ['Metformin 500 mg'],
  notes: null,
  updated_at: 'v1',
} as unknown as Patient;

let row: Record<string, unknown>;
let refuses: 'lists' | 'details' | null;
let fake: ReturnType<typeof recordingSupabase>;
const answer = (call: Call): Reply | undefined => {
  if (call.table !== 'patients') return undefined;
  if (call.operation === 'select') return { data: { ...row } };
  const part = 'first_name' in (call.payload as object) ? 'details' : 'lists';
  const version = call.filters.find(([, column]) => column === 'updated_at')?.[2];
  if (refuses === part || version !== row.updated_at)
    return { data: part === 'details' ? null : [] };
  row = { ...row, ...(call.payload as object), updated_at: `${row.updated_at}+` };
  return { data: part === 'details' ? row : [{ id: 'p-1', updated_at: row.updated_at }] };
};

const onOpenChange = vi.fn();
const KEYS = ['patient', 'patients', 'queue', 'prescriptions', 'medication-administrations'];
let client: QueryClient;
const open = (over: Partial<Patient> = {}) => {
  row = { ...patient, ...over };
  client = new QueryClient();
  for (const key of KEYS) client.setQueryData([key, 'p-1'], []);
  render(
    <QueryClientProvider client={client}>
      <EditPatientModal open onOpenChange={onOpenChange} patient={{ ...patient, ...over }} />
    </QueryClientProvider>
  );
};
const press = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => {
  screen.getByRole('button', { name: 'Save changes' }).focus();
  press('Save changes');
};
const written = () => fake.written('patients', 'update');

beforeEach(() => {
  vi.clearAllMocks();
  who.role = 'nurse';
  refuses = null;
  fake = recordingSupabase(answer);
  db.client = fake.client;
});

describe('allergies and medicines on the patient record', () => {
  it.each(['nurse', 'doctor'])('a %s sees both lists', (role) => {
    who.role = role;
    open();
    const allergies = screen.getByRole('list', { name: 'Allergies' });
    expect(within(allergies).getByText('Penicillin')).toBeInTheDocument();
    expect(within(allergies).getByText('Latex')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Medicines the patient takes now' })).toHaveTextContent(
      'Metformin 500 mg'
    );
  });

  it.each(['receptionist', 'admin'])('a %s does not', (role) => {
    who.role = role;
    open();
    expect(screen.getByLabelText(/First name/)).toBeInTheDocument();
    expect(screen.queryByText('Latex')).toBeNull();
    expect(screen.queryByLabelText(/Add allergies/)).toBeNull();
  });

  it('adds both, in live columns, and refreshes every list that shows them', async () => {
    open();
    type(/Add allergies/, 'Sulfa, penicillin');
    type(/Add medicines/, 'Aspirin 75 mg');
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(written()).toEqual([
      {
        allergies: ['Penicillin', 'Latex', 'Sulfa'],
        current_medications: ['Metformin 500 mg', 'Aspirin 75 mg'],
        updated_at: expect.any(String),
      },
    ]);
    expect(fake.refusedWrites()).toEqual([]);
    expect(toast.success).toHaveBeenCalledWith('Allergies and medicines saved');
    for (const key of KEYS)
      expect(client.getQueryState([key, 'p-1'])?.isInvalidated, key).toBe(true);
  });

  it('removes an allergy only after a second press that names it, and only when saved', async () => {
    open();
    press('Remove Penicillin');
    const question = screen.getByRole('alertdialog');
    expect(question).toHaveTextContent('Remove Penicillin from the allergies of Asha Rao?');
    fireEvent.click(within(question).getByRole('button', { name: 'Go back' }));
    expect(screen.queryByText('Removed when you save')).toBeNull();

    press('Remove Penicillin');
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove Penicillin' })
    );
    expect(await screen.findByText('Removed when you save')).toBeInTheDocument();
    expect(written()).toEqual([]);
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(row.allergies).toEqual(['Latex']);
  });

  it('a removal can be taken back before saving', async () => {
    open();
    press('Remove Metformin 500 mg');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    press('Keep Metformin 500 mg');
    expect(screen.queryByText('Removed when you save')).toBeNull();
  });

  it('shows "none known" and "nobody asked" as two different things', async () => {
    open({ allergies: ['NKDA'] });
    expect(screen.getByText('No known allergies.')).toBeInTheDocument();
  });

  it('records "none known" for a patient nobody had asked', async () => {
    open({ allergies: [] });
    expect(screen.getByText(/Nobody has recorded an answer/)).toBeInTheDocument();
    type(/Add allergies/, 'NKDA');
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(row.allergies).toEqual(['NKDA']);
  });

  it('refuses "none known" while allergies are on the list', async () => {
    open();
    type(/Add allergies/, 'NKDA');
    save();
    expect(await screen.findByText(/There are allergies on the list/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Add allergies/)).toBeInvalid();
    expect(screen.getByLabelText(/Add allergies/)).toHaveFocus();
    expect(written()).toEqual([]);
  });

  it('shows the list as it is now, and asks again, when a colleague changed it', async () => {
    open();
    row.allergies = ['Penicillin', 'Latex', 'Codeine'];
    type(/Add allergies/, 'Sulfa');
    save();
    expect(await screen.findByText(/A colleague changed these lists/)).toBeInTheDocument();
    expect(written()).toEqual([]);
    expect(screen.getByText('Codeine')).toBeInTheDocument();
    expect(screen.getByLabelText(/Add allergies/)).toHaveValue('Sulfa');
    expect(onOpenChange).not.toHaveBeenCalled();

    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(row.allergies).toEqual(['Penicillin', 'Latex', 'Codeine', 'Sulfa']);
  });

  it('says that nothing was saved when the database changes no row, and keeps what was typed', async () => {
    refuses = 'lists';
    open();
    type(/Add allergies/, 'Sulfa');
    type(/First name/, 'Aasha');
    save();
    const message = await screen.findByText(/Nothing was saved/);
    // The button is at the end of a long form and the message at the start: it has to come into view.
    await waitFor(() => expect(message.closest('[role="alert"]')).toHaveFocus());
    expect(screen.getByLabelText(/Add allergies/)).toHaveValue('Sulfa');
    expect(row.first_name).toBe('Asha');
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe('the other details in the same dialog', () => {
  it('are saved after the lists, on top of the version that the lists made', async () => {
    open();
    type(/Add allergies/, 'Sulfa');
    type(/First name/, 'Aasha');
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(row).toMatchObject({
      first_name: 'Aasha',
      allergies: ['Penicillin', 'Latex', 'Sulfa'],
    });
    // The details never carry the lists, so they cannot put an old list back.
    expect(written()[1]).not.toHaveProperty('allergies');
    expect(fake.refusedWrites()).toEqual([]);
  });

  it('keep what was typed when only they fail, and do not save the lists twice', async () => {
    refuses = 'details';
    open();
    type(/Add allergies/, 'Sulfa');
    type(/First name/, 'Aasha');
    save();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith('Allergies and medicines saved');
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/First name/)).toHaveValue('Aasha');
    expect(screen.getByLabelText(/Add allergies/)).toHaveValue('');
    expect(screen.getByText('Sulfa')).toBeInTheDocument();
  });

  it('do not overwrite a colleague who changed a detail while the dialog was open', async () => {
    open();
    row = { ...row, phone: '98400 11111', updated_at: 'v2' };
    type(/Add allergies/, 'Sulfa');
    type(/First name/, 'Aasha');
    save();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(row).toMatchObject({ phone: '98400 11111', first_name: 'Asha' });
    expect(row.allergies).toEqual(['Penicillin', 'Latex', 'Sulfa']);
  });

  it('do not hold up an allergy when an old record has gaps in them', async () => {
    open({ date_of_birth: '', first_name: '' });
    type(/Add allergies/, 'Sulfa');
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(row.allergies).toEqual(['Penicillin', 'Latex', 'Sulfa']);
    expect(written()).toHaveLength(1);
  });

  it('are not written, and nothing is said to be saved, when nothing changed', async () => {
    open();
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(written()).toEqual([]);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('a receptionist saves details as before', async () => {
    who.role = 'receptionist';
    open();
    type(/First name/, 'Aasha');
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(row.first_name).toBe('Aasha');
    expect(written()[0]).not.toHaveProperty('allergies');
  });
});
