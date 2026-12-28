import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PaymentDialog, type PaymentStart } from '@/components/billing/PaymentDialog';
import type { Payment } from '@/hooks/useBilling';
import { recordingSupabase, type Call } from '../nurse/recordingSupabase';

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
vi.mock('@/contexts/AuthContext', () => {
  const auth = {
    hospital: {
      id: 'h1',
      name: 'Sanjeevani Hospital',
      address: '14 MG Road',
      city: 'Pune',
      state: 'Maharashtra',
      zip: '411001',
      phone: null,
      email: null,
      license_number: 'MH-114',
    },
    profile: { id: 'cashier' },
    primaryRole: 'receptionist',
  };
  return { useAuth: () => auth };
});
vi.mock('@/hooks/useWorkflowOrchestrator', () => ({
  useWorkflowOrchestrator: () => ({ triggerWorkflow: vi.fn() }),
  WORKFLOW_EVENT_TYPES: {},
}));

let state: {
  invoice: Record<string, unknown>;
  payments: Payment[];
  fails: (call: Call) => boolean;
};

beforeEach(() => {
  state = {
    invoice: {
      id: 'inv-1',
      invoice_number: 'INV-000042',
      created_at: '2026-03-16T09:00:00Z',
      subtotal: 1000,
      discount: 0,
      tax: 0,
      total: 1000,
      paid_amount: 0,
      status: 'pending',
      patient: { id: 'p1', first_name: 'Asha', last_name: 'Rao', mrn: 'MRN-7' },
      items: [{ id: 'i1', description: 'X-ray chest', quantity: 1, unit_price: 1000, total: 1000 }],
    },
    payments: [],
    fails: () => false,
  };
  db.current = recordingSupabase((call) => {
    if (state.fails(call)) return { error: { message: 'TypeError: Failed to fetch' } };
    if (call.table === 'payments') {
      const row = { created_at: '2026-03-16T10:00:00Z', ...(call.payload as Payment) };
      state.payments.push(row);
      return { data: row };
    }
    if (call.operation === 'update') {
      Object.assign(state.invoice, call.payload);
      return { data: [{ id: 'inv-1' }] };
    }
    return { data: { ...state.invoice, payments: [...state.payments] } };
  });
});

const open = (start?: PaymentStart) => {
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <PaymentDialog open onOpenChange={onOpenChange} invoiceId="inv-1" start={start} />
    </QueryClientProvider>
  );
  return onOpenChange;
};
const isWrite = (table: string) => (call: Call) =>
  call.table === table && call.operation !== 'select';

describe('PaymentDialog', () => {
  it('takes the whole balance in cash with one press and says what was saved', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: 'Record ₹1,000.00 in cash' }));
    expect(await screen.findByText('Payment saved')).toBeInTheDocument();
    expect(screen.getByText('Paid in full')).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Saved payments' })).getByText('₹1,000.00')
    ).toBeInTheDocument();
    expect(state.invoice).toMatchObject({ paid_amount: 1000, status: 'paid' });
  });

  it('never asks for a card number', async () => {
    open();
    await userEvent.click(await screen.findByRole('radio', { name: 'Card machine' }));
    expect(screen.queryByLabelText(/card number|cvv|expiry/i)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Approval code'), '4111 1111 1111 1111');
    await userEvent.click(screen.getByRole('button', { name: /^Record/ }));
    expect(screen.getByText(/looks like a card number/)).toBeInTheDocument();
    expect(state.payments).toEqual([]);
  });

  it('records what is due and tells how much change to give', async () => {
    open();
    const amount = await screen.findByLabelText('Amount received (₹)');
    await userEvent.clear(amount);
    await userEvent.type(amount, '1500');
    expect(screen.getByText('Give ₹500.00 change')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Record ₹1,000.00 in cash' }));
    expect(await screen.findByText('Payment saved')).toBeInTheDocument();
    expect(screen.getByText('Give ₹500.00 change')).toBeInTheDocument();
    expect(state.payments.map((payment) => payment.amount)).toEqual([1000]);
  });

  it('keeps the unsaved part of a split, and a retry records only that part', async () => {
    state.fails = (call) =>
      isWrite('payments')(call) && (call.payload as Payment).payment_method === 'upi';
    open();
    const amount = await screen.findByLabelText('Amount received (₹)');
    await userEvent.clear(amount);
    await userEvent.type(amount, '300');
    await userEvent.click(screen.getByRole('button', { name: 'Add another way of paying' }));
    await userEvent.type(screen.getByLabelText('UPI reference (UTR)'), '412345678901');
    await userEvent.click(screen.getByRole('button', { name: 'Record ₹1,000.00' }));

    expect(
      await screen.findByText('Only the payments listed above were saved')
    ).toBeInTheDocument();
    expect(screen.queryByText('Payment saved')).not.toBeInTheDocument();
    expect(screen.getByLabelText('UPI reference (UTR)')).toHaveValue('412345678901');

    state.fails = () => false;
    await userEvent.click(screen.getByRole('button', { name: 'Record ₹700.00 by UPI' }));
    expect(await screen.findByText('Payment saved')).toBeInTheDocument();
    expect(state.payments.map((payment) => payment.amount)).toEqual([300, 700]);
    expect(state.invoice).toMatchObject({ paid_amount: 1000, status: 'paid' });
  });

  it('does not say all is well when the invoice was not updated', async () => {
    state.fails = isWrite('invoices');
    open();
    await userEvent.click(await screen.findByRole('button', { name: /^Record/ }));
    expect(
      await screen.findByText('The payment is saved. Do not take it again')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Record/ })).not.toBeInTheDocument();

    state.fails = () => false;
    await userEvent.click(screen.getByRole('button', { name: 'Update the invoice' }));
    expect(await screen.findByText('Payment saved')).toBeInTheDocument();
    expect(state.payments).toHaveLength(1);
    expect(state.invoice).toMatchObject({ paid_amount: 1000, status: 'paid' });
  });

  it('keeps what was typed when nothing could be saved', async () => {
    open();
    await userEvent.click(await screen.findByRole('radio', { name: 'UPI' }));
    await userEvent.type(screen.getByLabelText('UPI reference (UTR)'), '412345678901');
    state.fails = () => true;
    await userEvent.click(screen.getByRole('button', { name: /^Record/ }));
    expect(await screen.findByText('Not saved')).toBeInTheDocument();
    expect(screen.getByLabelText('UPI reference (UTR)')).toHaveValue('412345678901');
  });

  it('fills in one instalment when asked to', async () => {
    open({ amount: 250 });
    expect(await screen.findByLabelText('Amount received (₹)')).toHaveValue(250);
  });

  it('says so when the invoice cannot be read', async () => {
    state.fails = () => true;
    open();
    expect(await screen.findByRole('button', { name: /try again|retry/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Record/ })).not.toBeInTheDocument();
  });

  it('prints the real hospital, the items and the payments', async () => {
    open();
    await userEvent.click(await screen.findByRole('button', { name: /^Record/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open the receipt' }));
    const receipt = await screen.findByRole('article', { name: 'Receipt for invoice INV-000042' });
    await waitFor(() => expect(within(receipt).getByText('Cash')).toBeInTheDocument());
    expect(within(receipt).getByText('Sanjeevani Hospital')).toBeInTheDocument();
    expect(within(receipt).getByText('14 MG Road, Pune, Maharashtra 411001')).toBeInTheDocument();
    expect(within(receipt).getByText('X-ray chest')).toBeInTheDocument();
    expect(receipt).not.toHaveTextContent(/GST|CareSync|29AAAAA/);
  });
});
