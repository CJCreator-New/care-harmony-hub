import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PatientCheckOutModal } from '@/components/receptionist/PatientCheckOutModal';
import { QuickPaymentWidget } from '@/components/receptionist/QuickPaymentWidget';
import { instalmentOf, planProgress, type PaymentPlan } from '@/hooks/usePaymentPlans';
import BillingPage from '@/pages/billing/BillingPage';
import { recordingSupabase, type Call, type Reply } from '../nurse/recordingSupabase';

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;

const db = vi.hoisted(() => ({ current: null as any }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.current.client;
  },
}));
vi.mock('@/contexts/AuthContext', () => {
  const auth = {
    hospital: { id: 'h1', name: 'Sanjeevani Hospital' },
    profile: { id: 'cashier' },
    user: { id: 'u1' },
    primaryRole: 'receptionist',
    roles: ['receptionist'],
  };
  return { useAuth: () => auth };
});
vi.mock('@/hooks/useWorkflowOrchestrator', () => ({
  useWorkflowOrchestrator: () => ({ triggerWorkflow: vi.fn(async () => ({ told: 1 })) }),
  WORKFLOW_EVENT_TYPES: {},
}));
vi.mock('@/hooks/useAudit', () => ({ useAudit: () => ({ logActivity: vi.fn() }) }));
const completeService = vi.hoisted(() => vi.fn(async (_id: string) => ({})));
const queue = vi.hoisted(() => ({ entries: [] as unknown[] }));
vi.mock('@/hooks/useQueue', () => ({
  useActiveQueue: () => ({ data: queue.entries, isError: false }),
  useCompleteService: () => ({ mutateAsync: completeService, isPending: false }),
}));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const ASHA = '11111111-1111-4111-8111-111111111111';
const asha = { id: ASHA, first_name: 'Asha', last_name: 'Rao', mrn: 'MRN-7' };
const ravi = { id: 'p2', first_name: 'Ravi', last_name: 'Das', mrn: 'MRN-8' };
const invoice = (id: string, patient: typeof asha, over = {}) => ({
  id,
  hospital_id: 'h1',
  patient_id: patient.id,
  patient,
  invoice_number: `INV-${id}`,
  subtotal: 500,
  tax: 0,
  discount: 0,
  total: 500,
  paid_amount: 0,
  status: 'pending',
  created_at: '2026-12-01T09:00:00Z',
  items: [],
  payments: [],
  ...over,
});

let tables: Record<string, Record<string, unknown>[]>;
let fails: (call: Call) => boolean;
const lost = { error: { message: 'TypeError: Failed to fetch' } };

/** Answers reads with the rows that match the `eq` filters, one row for `.single()` by id. */
const answer = (call: Call): Reply | undefined => {
  if (fails(call)) return lost;
  if (call.operation === 'rpc') return { data: 'CLM-000001' };
  if (call.operation === 'insert') return { data: { id: 'new', ...(call.payload as object) } };
  const eq = call.filters.filter(([method]) => method === 'eq') as [string, string, unknown][];
  const rows = (tables[call.table] ?? []).filter((row) =>
    eq.every(([, column, value]) => !(column in row) || row[column] === value)
  );
  if (call.operation === 'update') {
    rows.forEach((row) => Object.assign(row, call.payload));
    return { data: rows };
  }
  const byId = eq.some(([, column]) => column === 'id');
  return { data: byId ? (rows[0] ?? null) : rows, count: rows.length };
};

beforeEach(() => {
  fails = () => false;
  completeService.mockClear();
  tables = {
    patients: [{ ...asha, hospital_id: 'h1' }],
    invoices: [invoice('A', asha), invoice('B', ravi)],
    insurance_claims: [],
    payment_plans: [],
  };
  db.current = recordingSupabase(answer);
});

const show = (children: ReactNode, path = '/billing') =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
const payButtons = () => screen.findAllByRole('button', { name: /^Take payment/ });

describe('/billing?patient=<id>', () => {
  it('shows the open invoices of that patient, with the payment one press away', async () => {
    show(<BillingPage />, `/billing?patient=${ASHA}`);
    await userEvent.click((await payButtons())[0]);
    expect(
      await screen.findByRole('button', { name: 'Record ₹500.00 in cash' })
    ).toBeInTheDocument();
    expect(screen.queryByText('INV-B')).not.toBeInTheDocument();
    const read = db.current.calls.find(
      (call: Call) =>
        call.table === 'invoices' && call.filters.some(([, column]) => column === 'patient_id')
    );
    expect(read.filters).toContainEqual(['not', 'status', 'in', '(paid,cancelled)']);
  });

  it('goes back to everyone', async () => {
    show(<BillingPage />, `/billing?patient=${ASHA}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Show all patients' }));
    expect((await screen.findAllByText('INV-B')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Show all patients' })).not.toBeInTheDocument();
  });

  it.each([
    ['an unknown id', '99999999-9999-4999-8999-999999999999'],
    ['something that is not an id', 'nobody'],
  ])('shows the normal page for %s', async (_, id) => {
    show(<BillingPage />, `/billing?patient=${id}`);
    expect((await screen.findAllByText('INV-A')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('INV-B').length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show all patients' })).not.toBeInTheDocument();
  });

  it('says so when the patient could not be read, which is not the same as unknown', async () => {
    fails = (call) => call.table === 'patients';
    show(<BillingPage />, `/billing?patient=${ASHA}`);
    expect(await screen.findByText(/Could not load the patient you came from/)).toBeInTheDocument();
  });
});

describe('BillingPage', () => {
  it('never shows an empty list when the invoices could not be read', async () => {
    fails = (call) => call.table === 'invoices';
    show(<BillingPage />);
    expect(await screen.findByText(/Could not load invoices/)).toBeInTheDocument();
    expect(screen.queryByText('Nothing to collect')).not.toBeInTheDocument();
  });

  it('calls an unpaid invoice past its date overdue', async () => {
    tables.invoices = [invoice('A', asha, { due_date: '2020-01-01', paid_amount: 100 })];
    show(<BillingPage />);
    expect((await screen.findAllByText('Overdue')).length).toBeGreaterThan(0);
  });
});

describe('the list of invoices', () => {
  const nameOf = (button: HTMLElement) => button.textContent;

  it('has nothing under "To collect" that is already paid, whatever its status says', async () => {
    tables.invoices = [
      invoice('A', asha),
      invoice('B', ravi, { paid_amount: 500, status: 'partial' }),
    ];
    show(<BillingPage />);
    expect((await screen.findAllByText('INV-A')).length).toBeGreaterThan(0);
    expect(screen.queryByText('INV-B')).not.toBeInTheDocument();
  });

  it('calls it a receipt only once money has come in', async () => {
    tables.invoices = [
      invoice('A', asha),
      invoice('B', ravi, { paid_amount: 200, status: 'partial' }),
    ];
    show(<BillingPage />);
    await screen.findAllByText('INV-A');
    const print = (number: string) =>
      screen.getAllByRole('button', { name: new RegExp(`(Receipt|bill) ?for invoice ${number}`) });
    expect(nameOf(print('INV-A')[0])).toContain('Print bill');
    expect(nameOf(print('INV-B')[0])).toContain('Receipt');
  });
});

describe('insurance claims', () => {
  const claim = (over = {}) => ({
    id: 'c1',
    patient_id: ASHA,
    patient: asha,
    invoice_id: 'A',
    claim_number: 'CLM-1',
    insurance_provider: 'Star Health',
    policy_number: null,
    claim_amount: 500,
    approved_amount: null,
    paid_amount: null,
    status: 'pending',
    denial_reason: null,
    created_at: '2026-12-02T09:00:00Z',
    ...over,
  });
  const openClaims = async () => {
    show(<BillingPage />);
    await userEvent.click(screen.getByRole('tab', { name: 'Insurance claims' }));
  };

  it('writes down that a claim was sent, and what the insurer answered', async () => {
    tables.insurance_claims = [claim()];
    await openClaims();
    await userEvent.click((await screen.findAllByRole('button', { name: /^Mark as sent/ }))[0]);
    await userEvent.click((await screen.findAllByRole('button', { name: /^Enter the answer/ }))[0]);
    await userEvent.click(screen.getByRole('radio', { name: 'Partly approved' }));
    await userEvent.type(screen.getByLabelText('Approved amount (₹)'), '400');
    await userEvent.click(screen.getByRole('button', { name: 'Save the answer' }));
    await waitFor(() =>
      expect(tables.insurance_claims[0]).toMatchObject({
        status: 'partially_approved',
        approved_amount: 400,
        patient_responsibility: 100,
      })
    );
    expect(db.current.refusedWrites()).toEqual([]);
  });

  it("puts the insurer's money on the invoice, not only on the claim", async () => {
    tables.insurance_claims = [claim({ status: 'approved', approved_amount: 400 })];
    await openClaims();
    await userEvent.click(
      (await screen.findAllByRole('button', { name: /^Record insurer payment/ }))[0]
    );
    tables.payments = [];
    db.current.setReply((call: Call) => {
      if (call.table === 'payments') {
        const row = { created_at: '2026-12-03T09:00:00Z', ...(call.payload as object) };
        (tables.invoices[0].payments as unknown[]).push(row);
        return { data: row };
      }
      return answer(call);
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Record ₹400.00 from insurance' })
    );
    expect(await screen.findByText('Payment saved')).toBeInTheDocument();
    expect(db.current.written('payments')).toEqual([
      expect.objectContaining({
        amount: 400,
        payment_method: 'insurance',
        reference_number: 'CLM-1',
      }),
    ]);
    expect(tables.invoices[0]).toMatchObject({ paid_amount: 400, status: 'partial' });
    await waitFor(() =>
      expect(tables.insurance_claims[0]).toMatchObject({ status: 'paid', paid_amount: 400 })
    );
    expect(db.current.refusedWrites()).toEqual([]);
  });

  it('does not say a claim changed when the change was refused without an error', async () => {
    tables.insurance_claims = [claim({ status: 'submitted' })];
    await openClaims();
    await userEvent.click((await screen.findAllByRole('button', { name: /^Enter the answer/ }))[0]);
    db.current.setReply((call: Call) =>
      call.operation === 'update' ? { data: [] } : answer(call)
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save the answer' }));
    expect(await screen.findByText('Answer not saved')).toBeInTheDocument();
  });

  it('saves a new claim without inventing a diagnosis, an insurer or an amount', async () => {
    await openClaims();
    await userEvent.click(screen.getByRole('button', { name: 'New claim' }));
    await userEvent.type(screen.getByLabelText('Search patients by name, MRN or phone'), 'Asha');
    await userEvent.click(await screen.findByRole('button', { name: /Asha Rao/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save claim' }));
    expect(screen.getByText('Enter the insurer or scheme.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Insurer or scheme'), 'CGHS');
    await userEvent.click(screen.getByRole('button', { name: 'Save claim' }));
    await waitFor(() => expect(db.current.written('insurance_claims')).toHaveLength(1));
    const [saved] = db.current.written('insurance_claims');
    expect(saved).toMatchObject({ claim_amount: 500, insurance_provider: 'CGHS', invoice_id: 'A' });
    expect(saved.diagnosis_codes).toBeUndefined();
    expect(saved).not.toHaveProperty('procedure_codes');
    expect(db.current.refusedWrites()).toEqual([]);
  });
});

describe('payment plans', () => {
  const plan = (over = {}): PaymentPlan => ({
    id: 'pl1',
    patient_id: ASHA,
    patient: asha,
    invoice_id: 'A',
    total_amount: 1000,
    remaining_balance: 1000,
    installment_amount: 333.34,
    installment_frequency: 'monthly',
    total_installments: 3,
    status: 'active',
    created_at: '2026-01-10T09:00:00Z',
    invoice: { id: 'A', invoice_number: 'INV-A', total: 1000, paid_amount: 0, status: 'pending' },
    ...over,
  });
  const paid = (paid_amount: number) =>
    plan({ invoice: { ...plan().invoice!, paid_amount, status: 'partial' } });

  it('never adds up to less than the balance', () => {
    expect(instalmentOf(1000, 3)).toBe(333.34);
    expect(instalmentOf(900, 3)).toBe(300);
    expect(instalmentOf(0.3, 3)).toBe(0.1);
  });

  it('follows the payments on the invoice, wherever they were taken', () => {
    const today = new Date(2026, 2, 12);
    expect(planProgress(plan(), today)).toMatchObject({ paidInstalments: 0, daysOverdue: 30 });
    expect(planProgress(paid(666.68), today)).toMatchObject({
      remaining: 333.32,
      paidInstalments: 2,
      daysOverdue: 0,
    });
    expect(planProgress(paid(1000), today)).toMatchObject({ isOver: true, paidInstalments: 3 });
  });

  it('is not finished while money is owed, however many instalments were taken', () => {
    expect(planProgress(paid(999)).isOver).toBe(false);
  });

  it('reports what an older version wrote on the plan only', () => {
    expect(planProgress(plan({ remaining_balance: 600 })).notOnInvoice).toBe(400);
  });

  it('collects an instalment as a payment on the invoice', async () => {
    tables.invoices = [invoice('A', asha, { total: 1000 })];
    tables.payment_plans = [plan() as unknown as Record<string, unknown>];
    show(<BillingPage />);
    await userEvent.click(screen.getByRole('tab', { name: 'Payment plans' }));
    await userEvent.click(
      (await screen.findAllByRole('button', { name: /^Collect instalment/ }))[0]
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Record ₹333.34 in cash' }));
    await waitFor(() =>
      expect(db.current.written('payments')).toEqual([
        expect.objectContaining({ invoice_id: 'A', amount: 333.34 }),
      ])
    );
  });

  it('creates a plan for what is still due', async () => {
    tables.invoices = [invoice('A', asha, { total: 1000, paid_amount: 100, status: 'partial' })];
    show(<BillingPage />);
    await userEvent.click(screen.getByRole('tab', { name: 'Payment plans' }));
    await userEvent.click(screen.getByRole('button', { name: 'New payment plan' }));
    await userEvent.type(screen.getByLabelText('Search patients by name, MRN or phone'), 'Asha');
    await userEvent.click(await screen.findByRole('button', { name: /Asha Rao/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Create payment plan' }));
    await waitFor(() =>
      expect(db.current.written('payment_plans')).toEqual([
        expect.objectContaining({
          invoice_id: 'A',
          total_amount: 900,
          installment_amount: 300,
          total_installments: 3,
        }),
      ])
    );
    expect(db.current.refusedWrites()).toEqual([]);
  });
});

describe('at the front desk', () => {
  it('takes a payment for any patient, on the invoice they choose', async () => {
    show(<QuickPaymentWidget />);
    await userEvent.click(screen.getByRole('button', { name: 'Take a payment' }));
    await userEvent.type(screen.getByLabelText('Search patients by name, MRN or phone'), 'Asha');
    await userEvent.click(await screen.findByRole('button', { name: /Asha Rao/ }));
    await userEvent.click((await payButtons())[0]);
    expect(
      await screen.findByRole('button', { name: 'Record ₹500.00 in cash' })
    ).toBeInTheDocument();
  });

  it('checks a patient out and says what is still due', async () => {
    queue.entries = [
      { id: 'q1', patient_id: ASHA, status: 'in_service', queue_number: 7, patient: asha },
      { id: 'q2', patient_id: 'p2', status: 'waiting', queue_number: 8, patient: ravi },
    ];
    const onOpenChange = vi.fn();
    show(<PatientCheckOutModal open onOpenChange={onOpenChange} />);
    const list = screen.getByRole('list', { name: 'Patients in service' });
    expect(within(list).getAllByRole('button')).toHaveLength(1);
    await userEvent.click(within(list).getByRole('button', { name: /Asha Rao/ }));
    expect(await screen.findByText('₹500.00 is still due')).toBeInTheDocument();
    expect(await payButtons()).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Check out' }));
    expect(completeService).toHaveBeenCalledWith('q1');
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('keeps the dialog open when the check-out failed', async () => {
    completeService.mockRejectedValueOnce(new Error('The connection was lost.'));
    const onOpenChange = vi.fn();
    const entry = { id: 'q1', patient_id: ASHA, queue_number: 7, patient: asha } as any;
    show(<PatientCheckOutModal open onOpenChange={onOpenChange} queueEntry={entry} />);
    await userEvent.click(screen.getByRole('button', { name: 'Check out' }));
    expect(await screen.findByText('Not checked out')).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
