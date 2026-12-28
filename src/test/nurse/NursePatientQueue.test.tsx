import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { QueueEntry } from '@/hooks/useQueue';

const queue = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useQueue', async (original) => ({
  ...(await original<typeof import('@/hooks/useQueue')>()),
  useActiveQueue: () => queue.current,
  useQueueRealtime: () => undefined,
}));

import { NursePatientQueue } from '@/components/nurse/NursePatientQueue';

const entry = (id: string, first: string, over: Partial<QueueEntry> = {}): QueueEntry => ({
  id,
  hospital_id: 'h-1',
  patient_id: `p-${id}`,
  appointment_id: null,
  queue_number: Number(id),
  priority: 'normal',
  status: 'waiting',
  department: null,
  assigned_to: null,
  check_in_time: new Date(Date.now() - 25 * 60_000).toISOString(),
  called_time: null,
  service_start_time: null,
  service_end_time: null,
  notes: null,
  created_at: new Date().toISOString(),
  patient: { id: `p-${id}`, first_name: first, last_name: 'Rao', mrn: `MRN-${id}` },
  ...over,
});
const done = [
  {
    id: 'c',
    ready_for_doctor: true,
    vitals_completed: true,
    completed_at: null,
    created_at: '',
    notes: null,
  },
];

const onStartPrep = vi.fn();
const onRecordVitals = vi.fn();
const show = (state: Record<string, unknown>) => {
  queue.current = { isLoading: false, isError: false, refetch: vi.fn(), ...state };
  render(
    <MemoryRouter>
      <NursePatientQueue onStartPrep={onStartPrep} onRecordVitals={onRecordVitals} />
    </MemoryRouter>
  );
};
const row = (name: string) => screen.getByRole('heading', { name }).closest('li')!;

beforeEach(() => vi.clearAllMocks());

describe('NursePatientQueue', () => {
  it('carries the patient of the row into each action', () => {
    const asha = entry('1', 'Asha', {
      patient: { ...entry('1', 'Asha').patient!, allergies: ['Penicillin'] },
    });
    show({ data: [asha, entry('2', 'Bala')] });
    expect(within(row('Asha Rao')).getByText('Allergies: Penicillin')).toBeInTheDocument();
    expect(within(row('Bala Rao')).getByText(/1 ahead/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Start prep for Asha Rao' }));
    expect(onStartPrep).toHaveBeenCalledWith(asha);
    fireEvent.click(screen.getByRole('button', { name: 'Record vitals for Bala Rao' }));
    expect(onRecordVitals).toHaveBeenCalledWith(expect.objectContaining({ id: 'p-2' }));
    expect(screen.getByRole('link', { name: 'Medicines due for Bala Rao' })).toHaveAttribute(
      'href',
      '/hospital/nurse/medications?patient=p-2'
    );
  });

  it('does not ask for preparation twice, or before an emergency bypass', () => {
    show({
      data: [
        entry('1', 'Asha', { notes: '[EMERGENCY BYPASS: chest pain]' }),
        entry('2', 'Bala', { prep: done }),
      ],
    });
    expect(screen.queryByRole('button', { name: /Start prep/ })).toBeNull();
    expect(within(row('Asha Rao')).getByText(/straight to the doctor/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Ready for the doctor 1/ })).toBeInTheDocument();
  });

  it('says that the queue could not be loaded, never that it is empty', () => {
    show({ data: undefined, isError: true });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the patient queue');
    expect(screen.queryByText(/No patients in the queue/)).toBeNull();
  });

  it('keeps the last list on screen when a refresh fails', () => {
    show({ data: [entry('1', 'Asha')], isError: true });
    expect(screen.getByRole('alert')).toHaveTextContent('this list may be old');
    expect(row('Asha Rao')).toBeInTheDocument();
  });

  it('finds a patient by name, MRN or token', () => {
    show({ data: [entry('1', 'Asha'), entry('2', 'Bala')] });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'mrn-2' } });
    expect(screen.queryByRole('heading', { name: 'Asha Rao' })).toBeNull();
    expect(row('Bala Rao')).toBeInTheDocument();
  });
});
