import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ReportsPage from '@/pages/reports/ReportsPage';
import type { RecordedCall } from '../../src/test/frontdesk/recordingSupabase';
import { createMockAuthContext } from '../../src/test/mocks/auth';

const db = await vi.hoisted(async () =>
  (await import('../../src/test/frontdesk/recordingSupabase')).recordingSupabase()
);
const saved = vi.hoisted(() => ({ files: [] as [name: string, text: string][] }));

vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => createMockAuthContext({ roles: ['admin'], primaryRole: 'admin' }),
}));
vi.mock('@/hooks/useActivityLog', () => ({ useActivityLog: () => ({ logActivity: vi.fn() }) }));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/utils/csv', async (original) => ({
  ...(await original<typeof import('@/utils/csv')>()),
  downloadCsv: (name: string, text: string) => saved.files.push([name, text]),
}));

// jsdom draws nothing, so the charts have no size to follow.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

const at = (day: string, time = '10:00') => new Date(`${day}T${time}:00`).toISOString();
const person = (id: string, first_name: string, last_name: string) => ({
  id,
  user_id: `${id}-login`,
  first_name,
  last_name,
  is_active: true,
});

let tables: Record<string, object[]>;
let failing: (call: RecordedCall) => boolean;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 2, 17, 12, 0) });
  saved.files = [];
  failing = () => false;
  tables = {
    payments: [
      { id: '1', amount: 5000, payment_method: 'cash', payment_date: at('2026-03-17') },
      { id: '2', amount: 120000, payment_method: 'upi', payment_date: at('2026-03-16') },
    ],
    invoices: [
      {
        id: '1',
        total: 165520,
        paid_amount: 125000,
        status: 'partial',
        created_at: at('2026-03-16'),
        payments: [{ amount: 125000 }],
      },
    ],
    consultations: [{ id: '1', doctor_id: 'dr' }],
    prescriptions: [
      { id: '1', prescribed_by: 'dr', dispensed_by: null },
      { id: '2', prescribed_by: 'dr-login', dispensed_by: null },
    ],
    lab_orders: [{ id: '1', ordered_by: 'dr', processed_by: null }],
    appointments: [
      { id: '1', scheduled_date: '2026-03-16', status: 'no_show', created_by: null },
      { id: '2', scheduled_date: '2026-03-17', status: 'completed', created_by: null },
    ],
    patient_queue: [
      { id: '1', check_in_time: at('2026-03-17', '09:00'), service_start_time: null },
      {
        id: '2',
        check_in_time: at('2026-03-17', '09:00'),
        service_start_time: at('2026-03-17', '09:25'),
      },
    ],
    profiles: [person('nu', 'Meera', 'Nair'), person('dr', 'Ananya', 'Iyer')],
    user_roles: [
      { id: '1', user_id: 'dr-login', role: 'doctor' },
      { id: '2', user_id: 'nu-login', role: 'nurse' },
    ],
  };
  db.reset();
  db.respond((call) => {
    if (failing(call)) return { error: { message: 'permission denied', code: '42501' } };
    const rows = tables[call.table] ?? [];
    const range = call.filters.find(([method]) => method === 'range') as
      [string, number, number] | undefined;
    // The server never gives more than 1,000 rows, whatever is asked for.
    const [from, to] = range ? [range[1], range[2]] : [0, 999];
    return { data: rows.slice(from, Math.min(to, from + 999) + 1), count: rows.length };
  });
});
afterEach(() => vi.useRealTimers());

function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}
const open = (address = '') =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[`/reports${address}`]}>
        <ReportsPage />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>
  );
/** The cell of the figures strip with this label. */
const figure = (label: string) =>
  screen
    .getAllByText(label)
    .find((element) => element.closest('dl'))!
    .closest('dl > *')!;
const cells = (row: RegExp) =>
  within(screen.getAllByRole('row', { name: row })[0])
    .getAllByRole('cell')
    .map((cell) => cell.textContent);

describe('money', () => {
  it('shows what was collected, billed and is still owed, in the last 7 days', async () => {
    open();
    expect(screen.getByText('11 Mar 2026 to 17 Mar 2026')).toBeInTheDocument();
    await waitFor(() => expect(figure('Collected')).toHaveTextContent('₹1,25,000.00'));
    expect(figure('Billed')).toHaveTextContent('₹1,65,520.00');
    expect(figure('Collected')).toHaveTextContent('Nothing recorded in the 7 days before');
    await waitFor(() => expect(figure('Owed now, all bills')).toHaveTextContent('₹40,520.00'));
    expect(cells(/UPI/)).toEqual(['UPI', '1', '₹1,20,000.00']);
  });

  it('adds up every payment, also after the first 1,000', async () => {
    tables.payments = Array.from({ length: 2400 }, (_, index) => ({
      id: String(index),
      amount: 10,
      payment_method: 'cash',
      payment_date: at('2026-03-15'),
    }));
    open();
    await waitFor(() => expect(figure('Collected')).toHaveTextContent('₹24,000.00'));
    expect(cells(/Cash/)).toEqual(['Cash', '2,400', '₹24,000.00']);
  });

  it.each(['payments', 'invoices'])('shows an error, never ₹0, when %s fail', async (table) => {
    failing = (call) => call.table === table && /\bamount/.test(call.columns ?? '');
    open();
    expect(await screen.findByText('Could not load bills and payments.')).toBeInTheDocument();
    expect(figure('Collected')).toHaveTextContent('—');
    expect(figure('Billed')).toHaveTextContent('—');
    expect(document.body).not.toHaveTextContent('₹0');

    failing = () => false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(figure('Collected')).toHaveTextContent('₹1,25,000.00'));
  });
});

describe('visits', () => {
  it('shows what became of booked visits, and how long patients waited', async () => {
    open('?view=visits');
    await waitFor(() => expect(figure('Visits completed')).toHaveTextContent('1'));
    await waitFor(() => expect(figure('Did not come')).toHaveTextContent('1of 2 booked'));
    await waitFor(() => expect(figure('Median wait')).toHaveTextContent('25 min'));
    expect(screen.getByText(/1 of 2 arrivals have no start time/)).toBeInTheDocument();
  });

  it.each([
    ['consultations', 'Visits completed', 'completed visits'],
    ['appointments', 'Visits booked', 'booked visits'],
    ['patient_queue', 'Median wait', 'waiting times'],
  ])('shows an error, never 0, when %s fail, and keeps the rest', async (table, label, name) => {
    failing = (call) => call.table === table;
    open('?view=visits');
    expect(await screen.findByText(`Could not load ${name}.`)).toBeInTheDocument();
    expect(figure(label)).toHaveTextContent('—');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('says that nothing was recorded when nobody came', async () => {
    tables.patient_queue = [];
    tables.appointments = [];
    open('?view=visits');
    await waitFor(() => expect(figure('Median wait')).toHaveTextContent('Not recorded'));
    expect(screen.getByText('Nobody was checked in on these days.')).toBeInTheDocument();
    expect(screen.getByText('No visits were booked for these days.')).toBeInTheDocument();
  });
});

describe('work recorded per person', () => {
  it('counts the records of each person, found by either of their ids', async () => {
    open('?view=work');
    await screen.findAllByText('Ananya Iyer');
    expect(cells(/Ananya Iyer/)).toEqual(['Ananya Iyer', '1', '2', '1']);
    expect(cells(/Meera Nair/)).toEqual(['Meera Nair', '0', '0']);
    expect(document.body).toHaveTextContent('phone calls, ward rounds and time spent are not');
    expect(document.body).not.toHaveTextContent(/top|best|rank|score|performance/i);
  });

  it('says which column could not be loaded, and keeps the others', async () => {
    failing = (call) => call.table === 'prescriptions' && !!call.columns?.includes('prescribed_by');
    open('?view=work');
    expect(await screen.findByText('Could not load prescriptions written.')).toBeInTheDocument();
    expect(cells(/Ananya Iyer/)).toEqual(['Ananya Iyer', '1', 'Not loaded', '1']);
  });

  it('shows no names with 0 when the staff list fails', async () => {
    failing = (call) => call.table === 'user_roles';
    open('?view=work');
    expect(await screen.findByText('Could not load the staff list.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  });
});

describe('the file and the days', () => {
  it('saves the figures that are on the screen', async () => {
    open('?period=today');
    await waitFor(() => expect(figure('Collected')).toHaveTextContent('₹5,000.00'));
    const button = screen.getByRole('button', { name: 'Export CSV' });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    const [name, text] = saved.files[0];
    expect(name).toBe('money-2026-03-17-to-2026-03-17.csv');
    for (const line of [
      '"Test Hospital"',
      '"17 Mar 2026"',
      '"Collected","5000"',
      '"Billed","0"',
      '"Owed now, all bills","40520"',
      '"Cash","1","5000"',
    ])
      expect(text.split('\r\n')).toContain(line);
  });

  it('writes "Not loaded" in the file for figures that failed', async () => {
    failing = (call) => call.table === 'payments';
    open();
    await screen.findByText('Could not load bills and payments.');
    const button = screen.getByRole('button', { name: 'Export CSV' });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    expect(saved.files[0][1]).toContain('"Collected","Not loaded"');
  });

  it('keeps two days that make no sense in the fields, and says why', async () => {
    open('?start=2026-03-01&end=2026-03-10');
    expect(screen.getByText('1 Mar 2026 to 10 Mar 2026')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Last day'), { target: { value: '2026-02-20' } });
    expect(screen.getByRole('alert')).toHaveTextContent('The first day must come before');
    expect(screen.getByLabelText('Last day')).toHaveValue('2026-02-20');
    expect(screen.getByText('1 Mar 2026 to 10 Mar 2026')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('First day'), { target: { value: '2026-02-01' } });
    expect(screen.getByTestId('address')).toHaveTextContent('?start=2026-02-01&end=2026-02-20');
    expect(screen.queryByText(/must come before/)).not.toBeInTheDocument();
  });

  it('keeps the days when another report is opened', async () => {
    open('?period=month');
    await userEvent.click(screen.getByRole('tab', { name: 'Visits' }));
    expect(screen.getByTestId('address')).toHaveTextContent('?period=month&view=visits');
    expect(screen.getByText('1 Mar 2026 to 17 Mar 2026')).toBeInTheDocument();
  });
});
