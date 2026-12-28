import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NewInvoiceDialog } from '@/components/billing/NewInvoiceDialog';
import { recordingSupabase, type Call, type Reply } from '../nurse/recordingSupabase';

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

const db = vi.hoisted(() => ({ current: null as any }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.current.client;
  },
}));
const auth = vi.hoisted(() => ({
  hospital: { id: 'h1', name: 'Sanjeevani Hospital' },
  profile: { id: 'cashier' },
  primaryRole: 'admin',
  roles: ['admin'],
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/useWorkflowOrchestrator', () => ({
  useWorkflowOrchestrator: () => ({ triggerWorkflow: vi.fn(async () => ({ told: 1 })) }),
  WORKFLOW_EVENT_TYPES: {},
}));

const patient = { id: 'p1', first_name: 'Asha', last_name: 'Rao', mrn: 'MRN-7' };
const today = new Date().toISOString();
const failed = { error: { message: 'TypeError: Failed to fetch' } };

let tables: Record<string, Reply>;
let created: Record<string, unknown> | undefined;

beforeEach(() => {
  created = undefined;
  Object.assign(auth, { primaryRole: 'admin', roles: ['admin'] });
  tables = {
    invoices: { data: [] },
    lab_orders: {
      data: [
        { id: 'lab-1', test_name: 'CBC', status: 'completed', created_at: today },
        { id: 'lab-2', test_name: 'Lipid profile', status: 'pending', created_at: today },
      ],
    },
    prescription_items: {
      data: [
        {
          id: 'med-1',
          medication_name: 'Paracetamol',
          dosage: '500 mg',
          quantity: 10,
          is_dispensed: true,
          created_at: today,
          medication: { unit_price: 2.5 },
          prescription: { patient_id: 'p1', status: 'dispensed' },
        },
      ],
    },
    consultations: {
      data: [
        {
          id: 'con-1',
          completed_at: today,
          created_at: today,
          doctor: { first_name: 'Meera', last_name: 'Iyer' },
        },
      ],
    },
  };
  db.current = recordingSupabase((call: Call) => {
    if (call.operation === 'rpc') return { data: 'INV-000009' };
    if (call.table === 'invoices' && call.operation === 'insert') {
      created = call.payload as Record<string, unknown>;
      return { data: created };
    }
    if (call.table === 'invoices' && created && call.filters.some(([, column]) => column === 'id'))
      return { data: { ...created, created_at: today, patient, items: [], payments: [] } };
    if (call.operation === 'select') return tables[call.table];
    return undefined;
  });
});

const open = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NewInvoiceDialog open onOpenChange={vi.fn()} patient={patient} />
    </QueryClientProvider>
  );
const price = (item: number) => screen.getByLabelText(`Unit price (₹) of item ${item}`);

describe('NewInvoiceDialog', () => {
  it('fills in the finished work and leaves a price that is not known empty', async () => {
    open();
    expect(await screen.findByLabelText('Description of item 1')).toHaveValue('CBC');
    expect(price(1)).toHaveValue(null);
    expect(screen.getByLabelText('Description of item 2')).toHaveValue('Paracetamol 500 mg');
    expect(price(2)).toHaveValue(2.5);
    expect(screen.getByLabelText('Quantity of item 2')).toHaveValue(10);
    expect(screen.getByLabelText('Description of item 3')).toHaveValue(
      'Consultation, Dr Meera Iyer'
    );
    expect(screen.getByText(/not done yet/)).toBeInTheDocument();
  });

  it('does not create an invoice while a price is missing', async () => {
    open();
    await screen.findByLabelText('Description of item 1');
    await userEvent.click(screen.getByRole('button', { name: 'Create invoice' }));
    expect(price(1)).toHaveFocus();
    expect(db.current.written('invoices')).toEqual([]);
  });

  it('saves the total that is on the screen and goes on to the payment', async () => {
    open();
    await screen.findByLabelText('Description of item 1');
    await userEvent.type(price(1), '300');
    await userEvent.type(price(3), '500');
    await userEvent.clear(screen.getByLabelText('GST (%) of item 2'));
    await userEvent.type(screen.getByLabelText('GST (%) of item 2'), '12');
    await userEvent.type(screen.getByLabelText('Discount (%), optional'), '10');
    // 825 - 82.50 + 12% of 22.50
    const shown = screen.getByText('Total').nextElementSibling;
    expect(shown).toHaveTextContent('₹745.20');

    await userEvent.click(screen.getByRole('button', { name: 'Create invoice' }));
    expect(
      await screen.findByRole('button', { name: 'Record ₹745.20 in cash' })
    ).toBeInTheDocument();
    expect(created).toMatchObject({ subtotal: 825, discount: 82.5, tax: 2.7, total: 745.2 });
    expect(db.current.written('invoice_items').map((item: any) => item.id)).toEqual([
      'lab-1',
      'med-1',
      'con-1',
    ]);
    expect(db.current.refusedWrites()).toEqual([]);
  });

  it('leaves out what is billed, and asks about what an older invoice names', async () => {
    tables.invoices = {
      data: [
        {
          invoice_number: 'INV-000002',
          consultation_id: 'con-1',
          created_at: today,
          items: [
            { id: 'med-1', description: 'Paracetamol 500 mg' },
            { id: 'random', description: 'Lab Test: CBC' },
          ],
        },
      ],
    };
    open();
    const others = await screen.findByRole('region', { name: 'Not on this invoice' });
    expect(within(others).getByText(/may already be on/)).toHaveTextContent('INV-000002');
    expect(screen.queryByLabelText('Description of item 1')).not.toBeInTheDocument();
    expect(screen.queryByText(/Paracetamol|Consultation/)).not.toBeInTheDocument();
    await userEvent.click(within(others).getByRole('button', { name: /CBC/ }));
    expect(screen.getByLabelText('Description of item 1')).toHaveValue('CBC');
  });

  it('names the list that could not be read', async () => {
    tables.prescription_items = failed;
    open();
    expect(await screen.findByText(/Could not load the medicines/)).toBeInTheDocument();
    expect(screen.getByLabelText('Description of item 1')).toHaveValue('CBC');
  });

  it('does not tell reception that all is billed: they may not read that work', async () => {
    Object.assign(auth, { primaryRole: 'receptionist', roles: ['receptionist'] });
    open();
    expect(await screen.findByText('The app cannot fill in the items for you')).toBeInTheDocument();
    expect(screen.queryByText(/No work without a bill/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Add an item' }));
    await userEvent.type(screen.getByLabelText('Description of item 1'), 'Consultation');
    await userEvent.type(price(1), '500');
    await userEvent.click(screen.getByRole('button', { name: 'Create invoice' }));
    expect(
      await screen.findByRole('button', { name: 'Record ₹500.00 in cash' })
    ).toBeInTheDocument();
  });

  it('offers nothing as unbilled when the invoices cannot be read', async () => {
    tables.invoices = failed;
    open();
    expect(await screen.findByText(/Could not load what is not billed yet/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Description of item 1')).not.toBeInTheDocument();
  });

  it('keeps the items on the screen when the save failed', async () => {
    open();
    await screen.findByLabelText('Description of item 1');
    await userEvent.type(price(1), '300');
    await userEvent.type(price(3), '500');
    db.current.setReply(() => failed);
    await userEvent.click(screen.getByRole('button', { name: 'Create invoice' }));
    expect(await screen.findByText('Invoice not created')).toBeInTheDocument();
    await waitFor(() => expect(price(1)).toHaveValue(300));
  });
});
