import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { recordingSupabase, type Call, type Reply } from './recordingSupabase';

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.client;
  },
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'nurse-1', user_id: 'u-1' }, hospital: { id: 'h-1' } }),
}));
const sync = vi.hoisted(() => ({ isOnline: true, queueAction: vi.fn() }));
vi.mock('@/hooks/useOfflineSync', () => ({ useOfflineSync: () => sync }));
const trigger = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useWorkflowOrchestrator', async (original) => ({
  ...(await original<typeof import('@/hooks/useWorkflowOrchestrator')>()),
  useWorkflowOrchestrator: () => ({ triggerWorkflow: trigger }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import { PatientPrepModal } from '@/components/nurse/PatientPrepModal';
import { isReadyForDoctor, type QueueEntry } from '@/hooks/useQueue';

const entry: QueueEntry = {
  id: 'q-1',
  hospital_id: 'h-1',
  patient_id: '22222222-2222-4222-8222-222222222222',
  appointment_id: null,
  queue_number: 7,
  priority: 'normal',
  status: 'waiting',
  department: null,
  assigned_to: 'dr-1',
  check_in_time: '2026-12-28T03:30:00Z',
  called_time: null,
  service_start_time: null,
  service_end_time: null,
  notes: '[ISOLATION REQUIRED] Fever for 3 days',
  created_at: '2026-12-28T03:30:00Z',
  patient: {
    id: '22222222-2222-4222-8222-222222222222',
    first_name: 'Asha',
    last_name: 'Rao',
    mrn: 'MRN-1',
    date_of_birth: '1980-01-01',
    gender: 'female',
    allergies: ['Penicillin'],
  },
};

let fake: ReturnType<typeof recordingSupabase>;
const onClose = vi.fn();
const start = async (reply?: (call: Call) => Reply | undefined, over: Partial<QueueEntry> = {}) => {
  fake = recordingSupabase((call) => {
    const special = reply?.(call);
    if (special) return special;
    if (call.table === 'patients' && call.operation === 'select')
      return {
        data: {
          allergies: ['Penicillin'],
          current_medications: ['Metformin 500 mg'],
          updated_at: 'v1',
        },
      };
    if (call.table === 'patients' && call.operation === 'update')
      return { data: [{ id: entry.patient_id, updated_at: 'v2' }] };
    return undefined;
  });
  db.client = fake.client;
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <PatientPrepModal entry={{ ...entry, ...over }} onClose={onClose} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await waitFor(() => expect(screen.queryByRole('status', { name: /Looking for/ })).toBeNull());
};
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const finish = () => fireEvent.click(screen.getByRole('button', { name: 'Mark ready for doctor' }));
const writes = () =>
  fake.calls.filter((call) => call.operation === 'insert' || call.operation === 'update');
const saysNotReady = () => screen.findByText(/not marked ready|still to be prepared/);

beforeEach(() => {
  vi.clearAllMocks();
  sync.isOnline = true;
  sync.queueAction.mockReturnValue(true);
  trigger.mockResolvedValue({ told: 1 });
});

describe('PatientPrepModal', () => {
  it('saves vitals, allergies and the reason, marks ready last, then tells the assigned doctor', async () => {
    await start();
    expect(screen.getByLabelText(/Why did the patient come/)).toHaveValue('Fever for 3 days');
    expect(await screen.findByText('On record: Metformin 500 mg')).toBeInTheDocument();
    type(/Heart rate/, '88');
    type(/Temperature/, '38.2');
    type(/New allergies/, 'Ibuprofen');
    type(/Note for the doctor/, 'Walks with help');
    finish();
    await waitFor(() => expect(onClose).toHaveBeenCalled());

    expect(writes().map((call) => call.table)).toEqual([
      'vital_signs',
      'patients',
      'patient_prep_checklists',
    ]);
    expect(fake.written('vital_signs')).toMatchObject([
      { heart_rate: 88, temperature: 38.2, blood_pressure_systolic: null },
    ]);
    expect(fake.written('patients', 'update')).toEqual([
      { allergies: ['Penicillin', 'Ibuprofen'], updated_at: expect.any(String) },
    ]);
    const [checklist] = fake.written('patient_prep_checklists');
    expect(checklist).toMatchObject({
      queue_entry_id: 'q-1',
      vitals_completed: true,
      allergies_verified: true,
      medications_reviewed: false,
      ready_for_doctor: true,
      notes: 'Fever for 3 days\nNurse: Walks with help',
    });
    expect(fake.refusedWrites()).toEqual([]);

    // What was written is what the doctor's list shows.
    expect(isReadyForDoctor({ ...entry, prep: [{ ...checklist, id: 'c' } as never] })).toBe(true);
    expect(trigger).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'patient.ready_for_doctor',
        data: expect.objectContaining({ doctorId: 'dr-1' }),
      })
    );
    expect(toast.success).toHaveBeenCalledWith('Asha Rao is ready. The doctor has a notice.');
  });

  it('does not claim a notice that nobody got', async () => {
    trigger.mockResolvedValue({ told: 0 });
    await start();
    type(/Heart rate/, '88');
    finish();
    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning.mock.calls[0][1]).toEqual({ description: 'No notice was sent.' });
  });

  it('needs vitals, or the reason they were not taken', async () => {
    await start();
    type(/Weight/, '61');
    finish();
    expect(screen.getByText(/Enter the vitals, or say why/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Vitals could not be taken'));
    finish();
    expect(screen.getByText('Write why the vitals were not taken.')).toBeInTheDocument();
    expect(writes()).toEqual([]);

    type(/^Why\?/, 'Patient refused');
    finish();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fake.written('vital_signs')).toEqual([]);
    expect(fake.written('patient_prep_checklists')[0]).toMatchObject({
      vitals_completed: false,
      ready_for_doctor: true,
      notes: 'Fever for 3 days\nVitals not taken: Patient refused',
    });
  });

  it.each([
    ['vital_signs', 'insert'],
    ['patient_prep_checklists', 'insert'],
    ['patient_queue', 'update'],
  ] as const)('a failed %s %s leaves the patient to prepare, and says so', async (table, op) => {
    await start(
      (call) =>
        call.table === table && call.operation === op
          ? { error: { code: '42501', message: 'denied' } }
          : undefined,
      { status: 'in_prep' }
    );
    type(/Heart rate/, '88');
    finish();
    await saysNotReady();
    expect(onClose).not.toHaveBeenCalled();
    expect(trigger).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Heart rate/)).toHaveValue(88);
    // The only write that means "ready" either failed or was never reached.
    const ready = fake.calls.filter(
      (call) => call.table === 'patient_prep_checklists' && call.payload
    );
    expect(ready).toHaveLength(table === 'patient_prep_checklists' ? 1 : 0);
  });

  it('a second try saves the same reading and keeps one checklist', async () => {
    let failing = true;
    await start((call) => {
      if (call.table === 'vital_signs' && call.operation === 'insert' && !failing)
        return { error: { code: '23505', message: 'duplicate key' } };
      if (call.table === 'patient_prep_checklists' && call.operation === 'select')
        return failing ? { error: { message: 'offline' } } : { data: [{ id: 'c-1' }] };
      return undefined;
    });
    type(/Heart rate/, '88');
    finish();
    await saysNotReady();
    failing = false;
    finish();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [first, second] = fake.written('vital_signs');
    expect(second.id).toBe(first.id);
    expect(fake.written('patient_prep_checklists', 'insert')).toEqual([]);
    expect(fake.written('patient_prep_checklists', 'update')).toHaveLength(1);
  });

  it('uses the vitals already taken for this visit', async () => {
    await start((call) =>
      call.table === 'vital_signs' && call.operation === 'select'
        ? {
            data: [
              {
                id: 'v-9',
                recorded_at: '2026-12-28T04:42:00Z',
                heart_rate: 72,
                blood_pressure_systolic: 120,
                blood_pressure_diastolic: 80,
                oxygen_saturation: null,
                temperature: null,
                respiratory_rate: null,
              },
            ],
          }
        : undefined
    );
    expect(screen.getByText('BP 120/80, heart rate 72')).toBeInTheDocument();
    finish();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fake.written('vital_signs')).toEqual([]);
    expect(fake.written('patient_prep_checklists')[0]).toMatchObject({ vitals_completed: true });
  });

  it('tells the doctor about critical vitals even when preparation cannot be saved', async () => {
    await start((call) =>
      call.operation === 'insert' ? { error: { code: '42501', message: 'denied' } } : undefined
    );
    type(/SpO2/, '85');
    finish();
    expect(await screen.findByText('Notice sent to 1 person.')).toBeInTheDocument();
    expect(await saysNotReady()).toBeInTheDocument();
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(trigger.mock.calls[0][0].type).toBe('vitals.critical_alert');
  });

  it('puts allergies in the note when the patient record refuses them', async () => {
    await start((call) =>
      call.table === 'patients' && call.operation === 'update' ? { data: [] } : undefined
    );
    type(/Heart rate/, '88');
    type(/New allergies/, 'Sulfa');
    finish();
    expect(await screen.findByText('Not on the patient record: Sulfa')).toBeInTheDocument();
    expect(fake.written('patient_prep_checklists')[0].notes).toContain('NOT on the record: Sulfa');
    // It stays until the nurse has read it, and leads to the screen where it can be put right.
    expect(onClose).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Add it to the record' })).toHaveAttribute(
      'href',
      `/patients/${entry.patient_id}?edit=allergies`
    );
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('offline, keeps the vitals and does not pretend the patient is ready', async () => {
    sync.isOnline = false;
    await start();
    type(/Heart rate/, '88');
    fireEvent.click(screen.getByRole('button', { name: 'Keep vitals on this device' }));
    expect(await screen.findByText(/The vitals are on this device/)).toBeInTheDocument();
    expect(sync.queueAction).toHaveBeenCalledTimes(1);
    expect(writes()).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
  });
});
