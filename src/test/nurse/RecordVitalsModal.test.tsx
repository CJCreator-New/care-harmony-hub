import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { recordingSupabase } from './recordingSupabase';

const PATIENT = '22222222-2222-4222-8222-222222222222';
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

import { RecordVitalsModal, type VitalsPatient } from '@/components/nurse/RecordVitalsModal';

const asha: VitalsPatient = {
  id: PATIENT,
  first_name: 'Asha',
  last_name: 'Rao',
  mrn: 'MRN-1',
  date_of_birth: '1980-01-01',
  allergies: ['Penicillin'],
};

let fake: ReturnType<typeof recordingSupabase>;
const onOpenChange = vi.fn();
const open = (patient: VitalsPatient | null = asha) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RecordVitalsModal open onOpenChange={onOpenChange} patient={patient} />
    </QueryClientProvider>
  );
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save vitals' }));

beforeEach(() => {
  vi.clearAllMocks();
  sync.isOnline = true;
  sync.queueAction.mockReturnValue(true);
  trigger.mockResolvedValue({ told: 1 });
  fake = recordingSupabase();
  db.client = fake.client;
});

describe('RecordVitalsModal', () => {
  it('saves what was measured, with live columns and no zeros, and closes', async () => {
    open();
    expect(screen.getByText(/Allergies: Penicillin/)).toBeInTheDocument();
    type(/Heart rate/, '76');
    type(/SpO2/, '98');
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(fake.written('vital_signs')).toMatchObject([
      {
        patient_id: PATIENT,
        recorded_by: 'nurse-1',
        heart_rate: 76,
        oxygen_saturation: 98,
        blood_pressure_systolic: null,
      },
    ]);
    expect(fake.refusedWrites()).toEqual([]);
    expect(trigger).not.toHaveBeenCalled();
  });

  it('does not save an empty form', () => {
    open();
    save();
    expect(screen.getByText('Enter at least one reading.')).toBeInTheDocument();
    expect(fake.written('vital_signs')).toEqual([]);
  });

  it('says that a notice was sent only after one was, and who can have it', async () => {
    open();
    type(/SpO2/, '84');
    expect(screen.getByText(/the doctor must know now/)).toBeInTheDocument();
    expect(screen.queryByText(/Notice sent/)).toBeNull();
    save();
    expect(await screen.findByText('Notice sent to 1 doctor.')).toBeInTheDocument();
    expect(screen.getByText(/A notice can be missed/)).toBeVisible();
    expect(trigger).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'vitals.critical_alert',
        patientId: PATIENT,
        data: expect.objectContaining({ summary: expect.stringContaining('84%') }),
      })
    );
    // It stays until the nurse has read it.
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('says "Not sent. Call the doctor" when nobody was told', async () => {
    trigger.mockResolvedValue({ told: 0 });
    open();
    type(/SpO2/, '84');
    save();
    expect(await screen.findByText(/Not sent. Call the doctor now/)).toBeInTheDocument();
    expect(screen.queryByText(/Notice sent/)).toBeNull();
  });

  it('says "No doctor has this" when only the administrators were told', async () => {
    trigger.mockResolvedValue({ told: 2, onlyAdmins: true });
    open();
    type(/SpO2/, '84');
    save();
    expect(await screen.findByText('No doctor has this. Call a doctor now.')).toBeInTheDocument();
    expect(screen.getByText(/2 administrators have a notice/)).toBeInTheDocument();
  });

  it('still tells the doctor when saving fails, and keeps the readings', async () => {
    fake.setReply((call) =>
      call.table === 'vital_signs' ? { error: { code: '42501', message: 'denied' } } : undefined
    );
    open();
    type(/SpO2/, '84');
    save();
    expect(await screen.findByText(/Not saved. Your readings are still here/)).toBeInTheDocument();
    expect(trigger).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/SpO2/)).toHaveValue(84);

    // Trying again sends the same reading, and does not page the doctor twice.
    fake.setReply(() => undefined);
    save();
    await screen.findByRole('button', { name: 'Done' });
    const [first, second] = fake.written('vital_signs');
    expect(second.id).toBe(first.id);
    expect(trigger).toHaveBeenCalledTimes(1);
  });

  it('keeps vitals on the device when offline, with live columns, and does not claim more', async () => {
    sync.isOnline = false;
    open();
    type(/Heart rate/, '76');
    save();
    await waitFor(() => expect(sync.queueAction).toHaveBeenCalledTimes(1));
    const [, table, row, label] = sync.queueAction.mock.calls[0];
    expect(table).toBe('vital_signs');
    expect(label).toBe('Asha Rao');
    expect(row).toMatchObject({ heart_rate: 76, oxygen_saturation: null });
    expect(row.client_recorded_at).toBeTruthy();
    expect(fake.written('vital_signs')).toEqual([]);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith(
      expect.stringContaining('on this device only'),
      expect.anything()
    );
  });

  it('keeps them on the device when the connection drops during saving', async () => {
    fake.setReply(() => ({ error: { code: '', message: 'TypeError: Failed to fetch' } }));
    open();
    type(/Heart rate/, '76');
    save();
    await waitFor(() => expect(sync.queueAction).toHaveBeenCalledTimes(1));
  });

  it('offline, takes an MRN when the patient is not in the queue', async () => {
    sync.isOnline = false;
    open(null);
    type(/^MRN/, 'MRN-77');
    fireEvent.click(screen.getByRole('button', { name: 'Use this MRN' }));
    type(/Heart rate/, '80');
    save();
    await waitFor(() =>
      expect(sync.queueAction.mock.calls[0]?.[2]).toMatchObject({ patient_id: 'MRN-77' })
    );
  });

  it('turns a °F reading into the °C the nurse should enter', () => {
    open();
    type(/Temperature/, '101.3');
    expect(screen.getByText(/101.3 °F is 38.5 °C/)).toBeInTheDocument();
    save();
    expect(fake.written('vital_signs')).toEqual([]);
  });
});
