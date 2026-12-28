import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LabTechDashboard } from '@/components/dashboard/LabTechDashboard';
import { createMockAuthContext } from '@/test/mocks/auth';
import { render } from '@/test/test-utils';

const db = await vi.hoisted(async () =>
  (await import('@/test/frontdesk/recordingSupabase')).recordingSupabase()
);
vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () =>
    createMockAuthContext({ primaryRole: 'lab_technician', roles: ['lab_technician'] }),
}));

const at = '2026-03-17T08:00:00Z';
const order = (id: string, more: object = {}) => ({
  id,
  test_name: `Test ${id}`,
  status: 'pending',
  priority: 'normal',
  is_critical: false,
  created_at: at,
  updated_at: at,
  results: null,
  patient: { id: 'p', first_name: 'Ravi', last_name: 'Kumar', mrn: 'MRN-1' },
  ...more,
});

/** The figure next to a label in the strip below the list. */
const figure = async (label: string) =>
  within((await screen.findByText(label, { selector: 'dt, dt *' })).closest('div')!);

beforeEach(() => db.reset());

describe('LabTechDashboard', () => {
  it('never shows a count as 0 when nothing could be loaded', async () => {
    db.respond(() => ({ error: { message: 'down' } }));
    render(<LabTechDashboard />);
    expect(await screen.findByText('Could not load lab orders.')).toBeInTheDocument();
    expect(await screen.findByText('The counts could not be loaded')).toBeInTheDocument();
    expect(screen.queryByText('No open lab orders')).not.toBeInTheDocument();
    for (const label of ['Critical, not read back', 'To collect', 'Finished today'])
      expect((await figure(label)).getByText('—')).toBeInTheDocument();
  });

  it('says that nothing is open only after a list that did load', async () => {
    db.respond(() => ({ data: [], count: 0 }));
    render(<LabTechDashboard />);
    expect(await screen.findByText('No open lab orders')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect((await figure('To collect')).getByText('0')).toBeInTheDocument();
  });

  it('shows the first ten to do, the most pressing first, and leaves out what is finished', async () => {
    const routine = Array.from({ length: 11 }, (_, n) => order(`routine-${n}`));
    const finished = order('finished', { status: 'completed', completed_at: at });
    const urgent = order('urgent', { priority: 'urgent' });
    const unread = order('unread', { status: 'completed', completed_at: at, is_critical: true });
    db.respond(({ filters }) => {
      const has = (name: string) => filters.some(([, column]) => column === name);
      if (has('is_critical')) return { data: [unread] };
      const statuses = filters.find(([, column]) => column === 'status')?.[2] as string[];
      return { data: statuses.includes('pending') ? [...routine, urgent] : [finished], count: 3 };
    });
    render(<LabTechDashboard />);
    const rows = (await screen.findAllByRole('row')).slice(1);
    expect(rows).toHaveLength(10);
    expect(within(rows[0]).getByRole('button', { name: /Record read-back/ })).toBeInTheDocument();
    expect(within(rows[1]).getByText('Test urgent')).toBeInTheDocument();
    expect(screen.getByText(/10 of 13 shown/)).toBeInTheDocument();
    expect(screen.queryByText('Test finished')).not.toBeInTheDocument();
  });

  it('opens the same checks as the laboratory page before a sample counts as collected', async () => {
    db.respond(() => ({ data: [order('one')], count: 1 }));
    render(<LabTechDashboard />);
    const [, row] = await screen.findAllByRole('row');
    within(row)
      .getByRole('button', { name: /Collect sample/ })
      .click();
    const dialog = within(await screen.findByRole('dialog', { name: 'Collect sample' }));
    expect(dialog.getByRole('button', { name: 'Save sample' })).toBeDisabled();
    expect(db.find('lab_orders', 'update')).toEqual([]);
  });
});
