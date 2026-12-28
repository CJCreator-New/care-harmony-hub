import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/test/test-utils';
import { AdminDashboard } from '@/components/dashboard/AdminDashboard';
import { useActiveQueue } from '@/hooks/useQueue';
import { useWaitingOrders } from '@/hooks/useWaitingOrders';
import { useDischarges } from '@/modules/discharge-pipeline';

const db = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[]>,
  failing: '',
  asked: [] as { table: string; calls: [string, ...unknown[]][] }[],
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const calls: [string, ...unknown[]][] = [];
      db.asked.push({ table, calls });
      const query: object = new Proxy(
        {},
        {
          get: (_target, method: string) =>
            method === 'then'
              ? (resolve: (value: unknown) => unknown) => {
                  const rows = db.rows[table] ?? [];
                  return Promise.resolve(
                    db.failing === table
                      ? { data: null, count: null, error: { message: 'down' } }
                      : { data: rows, count: rows.length, error: null }
                  ).then(resolve);
                }
              : (...args: unknown[]) => {
                  calls.push([method, ...args]);
                  return query;
                },
        }
      );
      return query;
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => {
  const auth = { hospital: { id: 'h1', name: 'City Hospital' }, roles: ['admin'] };
  return { useAuth: () => auth };
});
vi.mock('@/hooks/useQueue', () => ({ useActiveQueue: vi.fn(), useQueueRealtime: vi.fn() }));
vi.mock('@/hooks/useWaitingOrders', () => ({ useWaitingOrders: vi.fn() }));
vi.mock('@/modules/discharge-pipeline', () => ({
  useDischarges: vi.fn(),
  waitsFor: (discharge: { waits: string[] }) => discharge.waits,
}));

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const pharmacyRetry = vi.fn();
function setShared({
  queue = [] as object[],
  prescriptions = 0,
  prescriptionsFail = false,
  discharges = [] as object[] | undefined,
  isSetupMissing = false,
} = {}) {
  vi.mocked(useActiveQueue).mockReturnValue({
    data: queue,
    isError: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useActiveQueue>);
  vi.mocked(useWaitingOrders).mockReturnValue([
    {
      name: 'Prescriptions to check',
      team: 'pharmacist',
      path: '/pharmacy',
      count: prescriptionsFail ? undefined : prescriptions,
      since: prescriptions > 0 ? ago(90) : undefined,
      isLoading: false,
      isError: prescriptionsFail,
      refetch: pharmacyRetry,
    },
    {
      name: 'Bills to pay',
      team: 'receptionist',
      path: '/billing',
      count: 40,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    },
  ]);
  vi.mocked(useDischarges).mockReturnValue({
    open: discharges,
    isError: isSetupMissing,
    isSetupMissing,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useDischarges>);
}
const attention = () =>
  within(
    screen.getByRole('heading', { name: 'Needs attention' }).closest('section') as HTMLElement
  );
const figure = (label: string) => screen.getByText(label).closest('div');

describe('AdminDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(db, { rows: {}, failing: '', asked: [] });
    setShared();
  });

  it('lists what needs an admin, the most harmful first, each with a link', async () => {
    db.rows = {
      lab_orders: [{ completed_at: ago(25) }],
      medications: [
        { current_stock: 0, minimum_stock: 10 },
        { current_stock: 10, minimum_stock: 10 },
        { current_stock: 11, minimum_stock: 10 },
      ],
      staff_invitations: [{ expires_at: ago(5) }, { expires_at: ago(-600) }],
    };
    setShared({
      queue: [
        { status: 'waiting', check_in_time: ago(102) },
        { status: 'called', check_in_time: ago(61) },
        { status: 'waiting', check_in_time: ago(59) },
        { status: 'in_service', check_in_time: ago(200) },
      ],
      prescriptions: 3,
      discharges: [
        { waits: ['billing'], updated_at: ago(30) },
        { waits: ['nurse'], updated_at: ago(400) },
      ],
    });
    render(<AdminDashboard />);

    const links = await attention().findAllByRole('link');
    expect(links.map((link) => [link.getAttribute('href'), link.textContent])).toEqual([
      ['/laboratory', '1 critical result is not acknowledged yetLongest wait 25 min'],
      ['/queue', '2 patients have waited an hour or moreLongest wait 1 h 42 min'],
      ['/pharmacy', '3 prescriptions wait at the pharmacyLongest wait 1 h 30 min'],
      ['/inventory', '1 medicine is out of stock, 1 medicine is running low'],
      ['/workflow/discharge', '1 discharge waits for the bill to be clearedLongest wait 30 min'],
      ['/settings/staff', '2 staff invitations are not accepted yet, 1 link has expired'],
    ]);
  });

  it('counts a critical result until its read-back is confirmed', async () => {
    render(<AdminDashboard />);
    await attention().findByText('Nothing needs you now');
    const { calls } = db.asked.find((query) => query.table === 'lab_orders')!;
    expect(calls).toContainEqual(['eq', 'is_critical', true]);
    expect(calls).toContainEqual([
      'or',
      expect.stringContaining('verbalReadBackConfirmed.is.null'),
    ]);
  });

  it('says what it could not read, and does not say that nothing needs attention', async () => {
    db.failing = 'lab_orders';
    setShared({ prescriptionsFail: true });
    render(<AdminDashboard />);
    const alert = await attention().findByRole('alert');
    await waitFor(() =>
      expect(alert).toHaveTextContent('Could not load critical results and prescriptions.')
    );
    expect(screen.queryByText('Nothing needs you now')).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(pharmacyRetry).toHaveBeenCalled();
  });

  it('leaves discharges out while their database update is missing', async () => {
    setShared({ discharges: undefined, isSetupMissing: true });
    render(<AdminDashboard />);
    expect(await attention().findByText(/^We checked/)).not.toHaveTextContent('discharges');
    expect(attention().queryByRole('alert')).toBeNull();
  });

  it("counts today's figures from their rows", async () => {
    db.rows = {
      appointments: [{ status: 'completed' }, { status: 'cancelled' }, { status: 'scheduled' }],
      patient_queue: [
        {
          department: 'Cardiology',
          status: 'completed',
          check_in_time: ago(60),
          service_start_time: ago(40),
        },
        {
          department: 'Cardiology',
          status: 'in_service',
          check_in_time: ago(50),
          service_start_time: ago(10),
        },
        {
          department: null,
          status: 'waiting',
          check_in_time: ago(5),
          service_start_time: null,
        },
      ],
      payments: [{ amount: 1500 }, { amount: '250.5' }],
      invoices: [{ id: 'i1' }],
    };
    render(<AdminDashboard />);
    await waitFor(() => expect(figure('Appointments')).toHaveTextContent('3'));
    expect(figure('Appointments')).toHaveTextContent('1 completed, 1 cancelled');
    expect(figure('Patients checked in')).toHaveTextContent('31 with a doctor now');
    expect(figure('Average wait to be seen')).toHaveTextContent('30 min');
    expect(figure('Money received')).toHaveTextContent('₹1,751');
    expect(figure('Money received')).toHaveTextContent('1 bill is unpaid');
    expect(screen.getByText('Cardiology').closest('li')).toHaveTextContent(
      '2 patients, 1 completed, average wait 30 min'
    );
    expect(screen.getByText('No department').closest('li')).not.toHaveTextContent('average wait');
  });

  it.each(['appointments', 'patient_queue', 'payments', 'invoices'])(
    'shows a dash, never 0, when %s cannot be read',
    async (table) => {
      db.failing = table;
      render(<AdminDashboard />);
      expect(await screen.findByText("Could not load today's figures.")).toBeInTheDocument();
      for (const label of ['Appointments', 'Patients checked in', 'Money received']) {
        expect(figure(label)).not.toHaveTextContent('0');
      }
    }
  );

  it('lists the first steps for a new hospital, and leaves them out when all are done', async () => {
    setShared();
    db.rows = { profiles: [{}], departments: [{}], medications: [] };
    const { unmount } = render(<AdminDashboard />);
    const steps = await screen.findByRole('region', { name: 'First steps' });
    expect(within(steps).getByText('Add departments')).toHaveTextContent('Add departments, done');
    expect(within(steps).getByRole('link', { name: 'Invite staff' })).toHaveAttribute(
      'href',
      '/settings/staff'
    );
    expect(within(steps).getByRole('link', { name: 'Open inventory' })).toBeInTheDocument();
    unmount();

    db.rows = { profiles: [{}, {}], departments: [{}], medications: [{ current_stock: 9 }] };
    render(<AdminDashboard />);
    await waitFor(() =>
      expect(db.asked.filter(({ table }) => table === 'profiles')).toHaveLength(2)
    );
    expect(screen.queryByRole('region', { name: 'First steps' })).not.toBeInTheDocument();
  });
});
