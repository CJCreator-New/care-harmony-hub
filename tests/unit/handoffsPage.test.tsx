/** The hand-offs page: my tasks, and where work waits between teams, from live tables only. */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import WorkflowDashboard from '@/pages/integration/WorkflowDashboard';
import { recordingSupabase, type Call } from '@/test/nurse/recordingSupabase';

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof recordingSupabase> }));
const auth = vi.hoisted(() => ({ primaryRole: 'nurse' }));
const toasts = vi.hoisted(() => ({ undo: vi.fn(), error: vi.fn() }));

vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/components/ui/sonner', () => ({
  toast: { error: toasts.error },
  toastWithUndo: toasts.undo,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    hospital: { id: 'h1' },
    user: { id: 'u-me' },
    profile: { id: 'p-me', user_id: 'u-me' },
    primaryRole: auth.primaryRole,
  }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.current.client;
  },
}));

const task = {
  id: 't1',
  title: 'Review creatinine for Meena Rao',
  description: 'Creatinine is ready to review.',
  priority: 'high',
  due_date: null,
  created_at: new Date().toISOString(),
  patient: { id: 'pat-1', first_name: 'Meena', last_name: 'Rao', mrn: 'MRN-42' },
  assigned_by_profile: { first_name: 'Rohan', last_name: 'Iyer' },
};
const filter = (call: Call, column: string) =>
  call.filters.find(([, name]) => name === column)?.[2] as string | string[] | undefined;

const openPage = (role: string) => {
  auth.primaryRole = role;
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <WorkflowDashboard />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return userEvent.setup();
};
const row = (name: string) => screen.getByText(name).closest('li')!;

beforeEach(() => {
  vi.clearAllMocks();
  db.current = recordingSupabase((call) => {
    if (call.table === 'task_assignments') {
      return { data: call.operation === 'update' ? [{ id: 't1' }] : [{ ...task }] };
    }
    if (call.table === 'patient_queue') {
      const entry = {
        check_in_time: new Date(Date.now() - 45 * 60_000).toISOString(),
        queue_number: 1,
      };
      return {
        data: [
          { ...entry, id: 'q1', status: 'waiting', prep: [] },
          { ...entry, id: 'q2', status: 'waiting', prep: [{ ready_for_doctor: true }] },
          { ...entry, id: 'q3', status: 'in_service', prep: [{ ready_for_doctor: true }] },
        ],
      };
    }
    if (call.table === 'lab_orders') {
      const isScan = filter(call, 'test_category') === 'Radiology';
      return { data: [{ created_at: new Date().toISOString() }], count: isScan ? 2 : 4 };
    }
    return { data: [], count: 0 };
  });
});

describe('waiting for you', () => {
  it('asks for open tasks by profile id, and completes one in one press', async () => {
    const user = openPage('nurse');
    await user.click(await screen.findByRole('button', { name: /Done : Review creatinine/ }));

    const read = db.current.calls.find((call) => call.table === 'task_assignments')!;
    expect(filter(read, 'assigned_to')).toBe('p-me');
    expect(filter(read, 'status')).toEqual(['pending', 'in_progress']);
    await waitFor(() => expect(toasts.undo).toHaveBeenCalled());
    expect(db.current.written('task_assignments', 'update')).toEqual([
      { status: 'completed', completed_at: expect.any(String) },
    ]);
    expect(db.current.refusedWrites()).toEqual([]);

    toasts.undo.mock.calls[0][1]();
    await waitFor(() =>
      expect(db.current.written('task_assignments', 'update').at(-1)).toEqual({
        status: 'pending',
        completed_at: null,
      })
    );
  });

  it('says so when the database changed nothing', async () => {
    db.current.setReply((call) => ({
      data: call.table === 'task_assignments' && call.operation === 'select' ? [{ ...task }] : [],
      count: 0,
    }));
    const user = openPage('nurse');
    await user.click(await screen.findByRole('button', { name: /Done : Review creatinine/ }));
    await waitFor(() =>
      expect(toasts.error).toHaveBeenCalledWith('The task is still open', expect.anything())
    );
    expect(toasts.undo).not.toHaveBeenCalled();
    expect(screen.getByText(task.title)).toBeInTheDocument();
  });
});

describe('where work is waiting', () => {
  it('counts patients by the one rule for "ready for a doctor"', async () => {
    openPage('nurse');
    await waitFor(() => expect(row('Patients to prepare')).toHaveTextContent('1'));
    expect(row('Patients to prepare')).toHaveTextContent('Your team');
    expect(row('Patients to prepare')).toHaveTextContent('longest wait 45 minutes');
    expect(row('Patients ready for a doctor')).toHaveTextContent('1');
    await waitFor(() => expect(row('Samples to collect')).toHaveTextContent('4'));
    expect(row('Scans to finish')).toHaveTextContent('2');
  });

  it.each([
    ['receptionist', ['Bills to pay'], ['Samples to collect', 'Prescriptions to check']],
    ['pharmacist', ['Medicines to give out'], ['Bills to pay', 'Samples to collect']],
    ['lab_technician', ['Tests to finish'], ['Bills to pay', 'Patients to release']],
  ])('shows a %s no number that the database would hide from them', async (role, shown, hidden) => {
    openPage(role);
    await screen.findByText('Patients to prepare');
    for (const name of shown) expect(screen.getByText(name)).toBeInTheDocument();
    for (const name of hidden) expect(screen.queryByText(name)).not.toBeInTheDocument();
  });

  it('never shows a failed count as 0', async () => {
    db.current.setReply((call) =>
      call.table === 'lab_orders' ? { error: { message: 'offline' } } : { data: [], count: 0 }
    );
    openPage('admin');
    await waitFor(() => expect(row('Samples to collect')).toHaveTextContent('Could not load'));
    expect(within(row('Samples to collect')).queryByText('0')).not.toBeInTheDocument();
    expect(screen.getByText('Could not load some of these numbers.')).toBeInTheDocument();
  });
});
