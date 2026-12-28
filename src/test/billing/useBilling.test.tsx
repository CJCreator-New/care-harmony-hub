import type { ReactNode } from 'react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  balanceOf,
  useCreateInvoice,
  useInvoices,
  useInvoiceStats,
  usePatientBalance,
  useRecordPayments,
  type Payment,
} from '@/hooks/useBilling';
import type { PaymentPart } from '@/lib/clinical/billingMath';
import { recordingSupabase, type Call, type Reply } from '../nurse/recordingSupabase';

const db = vi.hoisted(() => ({ current: null as any }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.current.client;
  },
}));
vi.mock('@/contexts/AuthContext', () => {
  const auth = {
    hospital: { id: 'h1' },
    profile: { id: 'cashier' },
    primaryRole: 'receptionist',
  };
  return { useAuth: () => auth };
});
const trigger = vi.hoisted(() => vi.fn(async () => ({ told: 1 })));
vi.mock('@/hooks/useWorkflowOrchestrator', () => ({
  useWorkflowOrchestrator: () => ({ triggerWorkflow: trigger }),
  WORKFLOW_EVENT_TYPES: { INVOICE_CREATED: 'invoice.created' },
}));

const run = <T,>(hook: () => T) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(hook, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

const use = (reply?: (call: Call) => Reply | undefined) => {
  db.current = recordingSupabase(reply);
  return db.current as ReturnType<typeof recordingSupabase>;
};
const argOf = (call: Call, method: string, column?: string) =>
  call.filters.find(([name, first]) => name === method && (!column || first === column))?.[2];

beforeEach(() => trigger.mockClear());

// ── A small database for invoices and payments ────────────────────────────────

/** Keeps rows, refuses a second row with the same id, and fails on request. */
function account(start: { total: number; paid_amount?: number; payments?: Partial<Payment>[] }) {
  const state = {
    invoice: { id: 'inv-1', total: start.total, paid_amount: start.paid_amount ?? 0, status: '' },
    payments: (start.payments ?? []) as Payment[],
    /** Runs before a write. Return an error to fail it, after `store()` if it still arrived. */
    onWrite: (_call: Call, _store: () => void): unknown => null,
  };
  state.invoice.status = start.paid_amount ? 'partial' : 'pending';
  const refused = { data: null, error: { code: '23505', message: 'duplicate key' } };
  const supabase = use((call) => {
    if (call.table === 'payments' && call.operation === 'insert') {
      const row = call.payload as Payment;
      if (state.payments.some((payment) => payment.id === row.id)) return refused;
      const store = () => void state.payments.push(row);
      const error = state.onWrite(call, store);
      if (error) return { error };
      store();
      return { data: row };
    }
    if (call.table === 'invoices' && call.operation === 'update') {
      const error = state.onWrite(call, () => undefined);
      if (error) return { error };
      if (argOf(call, 'eq', 'paid_amount') !== state.invoice.paid_amount) return { data: [] };
      Object.assign(state.invoice, call.payload);
      return { data: [{ id: 'inv-1' }] };
    }
    if (call.table === 'invoices')
      return { data: { ...state.invoice, payments: [...state.payments] } };
    return undefined;
  });
  return { state, supabase };
}

const cash = (id: string, amount: number): PaymentPart => ({ id, method: 'cash', amount });
const upi = (id: string, amount: number, reference: string): PaymentPart => ({
  id,
  method: 'upi',
  amount,
  reference,
});
const lost = { message: 'TypeError: Failed to fetch' };

describe('useRecordPayments', () => {
  it('stores a split payment and marks the invoice paid', async () => {
    const { state, supabase } = account({ total: 1000 });
    const { result } = run(() => useRecordPayments());
    const outcome = await act(() =>
      result.current.mutateAsync({
        invoiceId: 'inv-1',
        parts: [cash('p1', 300), upi('p2', 700, '412345678901')],
      })
    );
    expect(state.invoice).toMatchObject({ paid_amount: 1000, status: 'paid' });
    expect(state.payments).toHaveLength(2);
    expect(state.payments[1]).toMatchObject({
      reference_number: '412345678901',
      received_by: 'cashier',
    });
    expect(outcome).toMatchObject({ invoiceUpdated: true, due: 0, problem: undefined });
    expect(supabase.refusedWrites()).toEqual([]);
  });

  it('says so when the money is stored but the invoice was not updated', async () => {
    const { state } = account({ total: 1000 });
    state.onWrite = (call) => (call.table === 'invoices' ? lost : null);
    const { result } = run(() => useRecordPayments());
    const outcome = await act(() =>
      result.current.mutateAsync({ invoiceId: 'inv-1', parts: [cash('p1', 400)] })
    );
    expect(outcome).toMatchObject({ invoiceUpdated: false, due: 600 });
    expect(outcome.saved).toHaveLength(1);

    // Trying again brings the invoice up to date and takes no second payment.
    state.onWrite = () => null;
    await act(() => result.current.mutateAsync({ invoiceId: 'inv-1', parts: [cash('p1', 400)] }));
    expect(state.payments).toHaveLength(1);
    expect(state.invoice).toMatchObject({ paid_amount: 400, status: 'partial' });
  });

  it('does not say "updated" when the update was refused without an error', async () => {
    const { state } = account({ total: 1000 });
    db.current.setReply((call: Call) => {
      if (call.table === 'invoices' && call.operation === 'update') return { data: [] };
      if (call.table === 'payments') {
        state.payments.push(call.payload as Payment);
        return { data: call.payload };
      }
      return { data: { ...state.invoice, payments: [...state.payments] } };
    });
    const { result } = run(() => useRecordPayments());
    const outcome = await act(() =>
      result.current.mutateAsync({ invoiceId: 'inv-1', parts: [cash('p1', 400)] })
    );
    expect(outcome.saved).toHaveLength(1);
    expect(outcome.invoiceUpdated).toBe(false);
  });

  it('does not repeat the first part when the second one failed', async () => {
    const { state } = account({ total: 1000 });
    const parts = [cash('p1', 300), upi('p2', 700, '412345678901')];
    state.onWrite = (call) => ((call.payload as Payment).id === 'p2' ? lost : null);
    const { result } = run(() => useRecordPayments());
    const first = await act(() => result.current.mutateAsync({ invoiceId: 'inv-1', parts }));
    expect(first.saved.map((payment) => payment.id)).toEqual(['p1']);
    expect(first).toMatchObject({ due: 700, problem: 'The connection was lost.' });
    expect(state.invoice).toMatchObject({ paid_amount: 300, status: 'partial' });

    state.onWrite = () => null;
    const second = await act(() => result.current.mutateAsync({ invoiceId: 'inv-1', parts }));
    expect(second.saved.map((payment) => payment.id)).toEqual(['p1', 'p2']);
    expect(state.payments).toHaveLength(2);
    expect(state.invoice).toMatchObject({ paid_amount: 1000, status: 'paid' });
  });

  it('finds a payment that arrived although its answer was lost', async () => {
    const { state } = account({ total: 500 });
    state.onWrite = (call, store) => {
      if (call.table !== 'payments') return null;
      store();
      return lost;
    };
    const { result } = run(() => useRecordPayments());
    const outcome = await act(() =>
      result.current.mutateAsync({ invoiceId: 'inv-1', parts: [cash('p1', 500)] })
    );
    expect(outcome.saved).toHaveLength(1);
    expect(outcome.due).toBe(0);
    expect(outcome.problem).toBeUndefined();
    expect(state.invoice).toMatchObject({ paid_amount: 500, status: 'paid' });
  });

  it('never takes more than is due now', async () => {
    // Another desk took ₹800 and its invoice update failed, so the invoice still says ₹0 paid.
    const { state } = account({ total: 1000, payments: [{ id: 'other', amount: 800 }] });
    const { result } = run(() => useRecordPayments());
    await act(() =>
      expect(
        result.current.mutateAsync({ invoiceId: 'inv-1', parts: [cash('p1', 500)] })
      ).rejects.toThrow('Only ₹200.00 is due now')
    );
    expect(state.payments).toHaveLength(1);
  });

  it('refuses the same UPI reference twice on one invoice', async () => {
    const { state } = account({
      total: 1000,
      paid_amount: 500,
      payments: [
        { id: 'old', amount: 500, payment_method: 'upi', reference_number: '412345678901' },
      ],
    });
    const { result } = run(() => useRecordPayments());
    await act(() =>
      expect(
        result.current.mutateAsync({ invoiceId: 'inv-1', parts: [upi('p1', 500, '412345678901')] })
      ).rejects.toThrow('already on this invoice')
    );
    expect(state.payments).toHaveLength(1);
  });

  it('adds up with a payment that another desk records at the same moment', async () => {
    const { state } = account({ total: 1000 });
    let interrupted = false;
    state.onWrite = (call) => {
      if (call.table === 'invoices' && !interrupted) {
        interrupted = true;
        state.payments.push({ id: 'other', amount: 200 } as Payment);
        state.invoice.paid_amount = 200;
      }
      return null;
    };
    const { result } = run(() => useRecordPayments());
    await act(() => result.current.mutateAsync({ invoiceId: 'inv-1', parts: [cash('p1', 300)] }));
    expect(state.invoice).toMatchObject({ paid_amount: 500, status: 'partial' });
  });

  it('keeps money that an older invoice counts as paid without a payment row', async () => {
    const { state } = account({ total: 1000, paid_amount: 500 });
    const { result } = run(() => useRecordPayments());
    const request = { invoiceId: 'inv-1', parts: [cash('p1', 300)], carried: 500 };
    await act(() => result.current.mutateAsync(request));
    expect(state.invoice.paid_amount).toBe(800);
    await act(() => result.current.mutateAsync(request));
    expect(state.invoice.paid_amount).toBe(800);
  });

  it('records nothing when the invoice cannot be read', async () => {
    const supabase = use(() => ({ error: lost }));
    const { result } = run(() => useRecordPayments());
    await act(() =>
      expect(
        result.current.mutateAsync({ invoiceId: 'inv-1', parts: [cash('p1', 300)] })
      ).rejects.toThrow('Nothing more was recorded')
    );
    expect(supabase.written('payments')).toEqual([]);
  });
});

describe('useCreateInvoice', () => {
  const items = [
    { description: 'Consultation', quantity: 1, unit_price: 1000, item_type: 'service' },
    { description: 'Collar', quantity: 1, unit_price: 200, item_type: 'other', tax_percent: 5 },
  ];
  const works = (call: Call): Reply | undefined => {
    if (call.operation === 'rpc') return { data: 'INV-000009' };
    if (call.table === 'invoices' && call.operation === 'insert') return { data: call.payload };
    if (call.operation === 'update') return { data: [{ id: 'changed' }] };
    return undefined;
  };

  it('saves the discount, the GST and the total that the screen showed', async () => {
    const supabase = use(works);
    const { result } = run(() => useCreateInvoice());
    await act(() => result.current.mutateAsync({ patientId: 'p1', items, discountPercent: 10 }));
    expect(supabase.written('invoices')[0]).toMatchObject({
      subtotal: 1200,
      discount: 120,
      tax: 9,
      total: 1089,
      paid_amount: 0,
      status: 'pending',
    });
    expect(supabase.written('invoice_items').map((item) => item.description)).toEqual([
      'Consultation',
      'Collar (GST 5%)',
    ]);
    expect(supabase.refusedWrites()).toEqual([]);
    expect(trigger).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ invoiceNumber: 'INV-000009' }) })
    );
  });

  it('takes the invoice back when its items were not saved, and tells nobody', async () => {
    const supabase = use((call) =>
      call.table === 'invoice_items' ? { error: lost } : works(call)
    );
    const { result } = run(() => useCreateInvoice());
    await act(() =>
      expect(result.current.mutateAsync({ patientId: 'p1', items })).rejects.toThrow(
        'Nothing was billed'
      )
    );
    expect(supabase.written('invoices', 'update')).toEqual([
      expect.objectContaining({ status: 'cancelled' }),
    ]);
    expect(supabase.refusedWrites()).toEqual([]);
    expect(trigger).not.toHaveBeenCalled();
  });

  it('does not say "nothing was billed" when the cancelling was refused without an error', async () => {
    use((call) => {
      if (call.table === 'invoice_items') return { error: lost };
      if (call.table === 'invoices' && call.operation === 'update') return { data: [] };
      if (call.table === 'invoices' && call.operation === 'select')
        return { data: [{ id: 'still-there' }] };
      return works(call);
    });
    const { result } = run(() => useCreateInvoice());
    await act(() =>
      expect(result.current.mutateAsync({ patientId: 'p1', items })).rejects.toThrow(
        'Invoice INV-000009 may be on the list without items'
      )
    );
  });

  it('cancels a stranded invoice before it starts another one', async () => {
    let online = false;
    const supabase = use((call) => {
      const isWrite = call.operation === 'insert' || call.operation === 'update';
      const isNewInvoice = call.table === 'invoices' && call.operation === 'insert';
      return isWrite && !isNewInvoice && !online ? { error: lost } : works(call);
    });
    const { result } = run(() => useCreateInvoice());
    const bill = { patientId: 'p1', items };
    await act(() => expect(result.current.mutateAsync(bill)).rejects.toThrow());
    await act(() => expect(result.current.mutateAsync(bill)).rejects.toThrow());
    expect(supabase.written('invoices')).toHaveLength(1);
    online = true;
    await act(() => result.current.mutateAsync(bill));
    expect(supabase.written('invoices')).toHaveLength(2);
    const [first] = supabase.written('invoices');
    const cancelled = supabase.calls.filter(
      (call) => call.table === 'invoices' && call.operation === 'update'
    );
    expect(argOf(cancelled.at(-1)!, 'eq', 'id')).toBe(first.id);
  });

  it('refuses a charge that is already on an invoice', async () => {
    const supabase = use((call) =>
      call.table === 'invoice_items' && call.operation === 'select'
        ? {
            data: [
              {
                id: 'lab-1',
                description: 'CBC',
                invoice_id: 'inv-0',
                invoice: { status: 'paid', invoice_number: 'INV-000003' },
              },
            ],
          }
        : works(call)
    );
    const { result } = run(() => useCreateInvoice());
    const source = { ...items[0], description: 'CBC', sourceId: 'lab-1' };
    await act(() =>
      expect(result.current.mutateAsync({ patientId: 'p1', items: [source] })).rejects.toThrow(
        'CBC is already on invoice INV-000003'
      )
    );
    expect(supabase.written('invoices')).toEqual([]);
  });

  it('uses the id of the work as the id of the item, and moves it from a cancelled invoice', async () => {
    const supabase = use((call) => {
      if (call.table !== 'invoice_items') return works(call);
      if (call.operation === 'select')
        return {
          data: [{ id: 'lab-1', invoice_id: 'inv-0', invoice: { status: 'cancelled' } }],
        };
      return { data: [{ id: 'lab-1' }] };
    });
    const { result } = run(() => useCreateInvoice());
    await act(() =>
      result.current.mutateAsync({
        patientId: 'p1',
        items: [
          { ...items[0], sourceId: 'lab-1' },
          { ...items[0], sourceId: 'lab-2' },
        ],
      })
    );
    expect(supabase.written('invoice_items').map((item) => item.id)).toEqual(['lab-2']);
    expect(supabase.written('invoice_items', 'update')).toHaveLength(1);
    expect(supabase.refusedWrites()).toEqual([]);
  });
});

describe('what is owed', () => {
  it('is never negative and is nothing on a cancelled invoice', () => {
    expect(balanceOf({ total: 100, paid_amount: 40.1, status: 'partial' })).toBe(59.9);
    expect(balanceOf({ total: 100, paid_amount: 120, status: 'paid' })).toBe(0);
    expect(balanceOf({ total: 100, paid_amount: 0, status: 'cancelled' })).toBe(0);
  });

  it('usePatientBalance adds up the open invoices', async () => {
    use(() => ({
      data: [
        { id: 'a', total: 500, paid_amount: 100, status: 'partial' },
        { id: 'b', total: 300, paid_amount: 300, status: 'paid' },
        { id: 'c', total: 50.5, paid_amount: 0, status: 'pending' },
      ],
    }));
    const { result } = run(() => usePatientBalance('p1'));
    expect(result.current.totalDue).toBeUndefined();
    await waitFor(() => expect(result.current.totalDue).toBe(450.5));
    expect(result.current.openInvoices?.map((invoice) => invoice.id)).toEqual(['a', 'c']);
  });

  it('usePatientBalance does not say ₹0 when the read failed', async () => {
    use(() => ({ error: lost }));
    const { result } = run(() => usePatientBalance('p1'));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.totalDue).toBeUndefined();
    expect(result.current.openInvoices).toBeUndefined();
  });

  it('useInvoiceStats reads past the first 1000 invoices', async () => {
    const full = Array.from({ length: 1000 }, (_, id) => ({
      id,
      total: 10,
      paid_amount: 0,
      status: 'pending',
    }));
    use((call) => {
      const [, from] = call.filters.find(([name]) => name === 'range')!;
      return { data: from === 0 ? full : full.slice(0, 5) };
    });
    const { result } = run(() => useInvoiceStats());
    await waitFor(() =>
      expect(result.current.data).toEqual({ openCount: 1005, totalOutstanding: 10050 })
    );
  });
});

describe('useInvoices', () => {
  it('asks the server for the open ones and searches by number and by patient', async () => {
    const supabase = use((call) =>
      call.table === 'patients' ? { data: [{ id: 'p7' }] } : { data: [], count: 0 }
    );
    const { result } = run(() => useInvoices({ show: 'open', search: 'INV-000012' }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const read = supabase.calls.find((call) => call.table === 'invoices')!;
    expect(read.filters).toContainEqual(['not', 'status', 'in', '(paid,cancelled)']);
    expect(read.filters).toContainEqual([
      'or',
      'invoice_number.ilike.%INV-000012%,patient_id.in.(p7)',
    ]);
  });
});

describe('without a connection', () => {
  beforeEach(() => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    onlineManager.setOnline(false);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    onlineManager.setOnline(true);
  });

  it('refuses a payment at once, and does not record it later on its own', async () => {
    const { state } = account({ total: 1000 });
    const { result } = run(() => useRecordPayments());
    result.current.mutate({ invoiceId: 'inv-1', parts: [cash('p1', 300)] });
    await waitFor(() => expect(result.current.error?.message).toContain('You are offline'));
    onlineManager.setOnline(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(state.payments).toEqual([]);
  });

  it('refuses a new invoice at once', async () => {
    const supabase = use();
    const { result } = run(() => useCreateInvoice());
    result.current.mutate({ patientId: 'p1', items: [] });
    await waitFor(() => expect(result.current.error?.message).toContain('You are offline'));
    expect(supabase.written('invoices')).toEqual([]);
  });

  it('says that the balance could not be read instead of waiting for ever', async () => {
    use(() => ({ error: lost }));
    const { result } = run(() => usePatientBalance('p1'));
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
