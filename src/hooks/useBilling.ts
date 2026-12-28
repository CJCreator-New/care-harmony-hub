import { useEffect, useRef } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import {
  billTotals,
  lineTotal,
  methodLabel,
  toMoney,
  type BillLine,
  type PaymentPart,
} from '@/lib/clinical/billingMath';
import { formatCurrency } from '@/lib/format';
import { hasPermission } from '@/lib/permissions';
import { assertOnlineForCriticalAction } from '@/modules/offline-store';
import { sanitizePostgrestFilterValue } from '@/utils/sanitize';

export type InvoiceStatus = 'pending' | 'partial' | 'paid' | 'cancelled';

export interface Invoice {
  id: string;
  hospital_id: string;
  patient_id: string;
  consultation_id?: string | null;
  appointment_id?: string | null;
  invoice_number: string;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  paid_amount: number;
  status: InvoiceStatus;
  notes?: string | null;
  due_date?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at?: string | null;
  patient?: {
    id: string;
    first_name: string;
    last_name: string;
    mrn: string;
  } | null;
  items?: InvoiceItem[];
  payments?: Payment[];
}

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
  item_type: string;
  created_at: string;
}

export interface Payment {
  id: string;
  hospital_id: string;
  invoice_id: string;
  amount: number;
  payment_method: string;
  reference_number?: string | null;
  notes?: string | null;
  payment_date?: string;
  received_by?: string | null;
  created_at: string;
  receiver?: { first_name: string; last_name: string } | null;
}

type DbError = { message?: string; code?: string } | null | undefined;

const DUPLICATE_KEY = '23505';

/**
 * Money is never kept for later. By default a request waits for the connection and is then sent on
 * its own, when nobody is looking any more. With this it is tried at once and fails in sight.
 */
export const NOW_OR_NEVER = { networkMode: 'always' } as const;

/** ADR-0013: billing is refused while offline. */
export function requireConnection() {
  try {
    assertOnlineForCriticalAction('billing:finalize');
  } catch {
    throw new Error('You are offline. Nothing was saved.');
  }
}

/** What went wrong, in words the desk can act on. */
const reasonOf = (error: DbError): string => {
  if (error?.code === '42501') return 'Your account is not allowed to do this.';
  if (!error?.message || /fetch|network|timeout/i.test(error.message))
    return 'The connection was lost.';
  return error.message.replace(/\.?$/, '.');
};

const INVOICE_WITH_PATIENT = '*, patient:patients(id, first_name, last_name, mrn)' as const;

// ── Reading ───────────────────────────────────────────────────────────────────

/** `open`: something is still owed. */
export type InvoiceFilter = 'open' | 'paid' | 'cancelled' | 'all';
export const INVOICE_PAGE = 100;

/** The latest invoices that match, and how many there are in all. */
export function useInvoices({
  show = 'all',
  search = '',
  patientId,
}: { show?: InvoiceFilter; search?: string; patientId?: string | null } = {}) {
  const { hospital } = useAuth();
  const term = sanitizePostgrestFilterValue(search.trim());

  return useQuery({
    queryKey: ['invoices', hospital?.id, 'list', show, term, patientId ?? null],
    queryFn: async () => {
      let query = supabase
        .from('invoices')
        .select(INVOICE_WITH_PATIENT, { count: 'exact' })
        .eq('hospital_id', hospital!.id);

      if (show === 'open') query = query.not('status', 'in', '(paid,cancelled)');
      else if (show !== 'all') query = query.eq('status', show);
      if (patientId) query = query.eq('patient_id', patientId);
      if (term) {
        const patients = await matchingPatients(hospital!.id, term);
        const byNumber = `invoice_number.ilike.%${term}%`;
        query = query.or(
          patients.length ? `${byNumber},patient_id.in.(${patients.join(',')})` : byNumber
        );
      }

      const { data, count, error } = await query
        .order('created_at', { ascending: false })
        .limit(INVOICE_PAGE);
      if (error) throw error;
      const found = (data ?? []) as Invoice[];
      return {
        // The amounts decide what is owed, also when a status lags behind them.
        invoices: show === 'open' ? found.filter((invoice) => balanceOf(invoice) > 0) : found,
        total: count ?? found.length,
      };
    },
    enabled: !!hospital?.id,
    placeholderData: keepPreviousData,
    staleTime: 60 * 1000,
  });
}

/** People whose name (words in any order) or MRN matches. */
async function matchingPatients(hospitalId: string, term: string): Promise<string[]> {
  let query = supabase.from('patients').select('id').eq('hospital_id', hospitalId);
  for (const word of term.split(/\s+/).filter(Boolean).slice(0, 4))
    query = query.or(`first_name.ilike.%${word}%,last_name.ilike.%${word}%,mrn.ilike.%${word}%`);
  const { data, error } = await query.limit(100);
  if (error) throw error;
  return (data ?? []).map((patient) => patient.id);
}

/** One invoice with everything on it. Read again each time: someone is about to act on it. */
export function useInvoice(invoiceId: string | null | undefined) {
  return useQuery({
    queryKey: ['invoices', 'one', invoiceId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select(
          '*, patient:patients(id, first_name, last_name, mrn), items:invoice_items(*), payments:payments(*, receiver:profiles(first_name, last_name))'
        )
        .eq('id', invoiceId!)
        .single();
      if (error) throw error;
      return data as Invoice;
    },
    enabled: !!invoiceId,
    staleTime: 0,
    ...NOW_OR_NEVER,
  });
}

/** What is still owed on one invoice, in rupees. Never negative; nothing is owed on a cancelled one. */
export const balanceOf = (invoice: Pick<Invoice, 'total' | 'paid_amount' | 'status'>): number =>
  invoice.status === 'cancelled' ? 0 : Math.max(0, toMoney(invoice.total - invoice.paid_amount));

/**
 * What one patient still owes: every invoice with a balance, oldest first, and the sum.
 *
 * `totalDue` and `openInvoices` stay `undefined` until the invoices have been read, and after a
 * failed read. Do not treat `undefined` as zero: "nothing due" is only true when `totalDue === 0`.
 */
export function usePatientBalance(patientId: string | null | undefined) {
  const { hospital } = useAuth();

  const query = useQuery({
    queryKey: ['invoices', hospital?.id, 'patient-balance', patientId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select(INVOICE_WITH_PATIENT)
        .eq('hospital_id', hospital!.id)
        .eq('patient_id', patientId!)
        .neq('status', 'cancelled')
        .order('created_at', { ascending: true });

      if (error) throw error;
      const openInvoices = (data as Invoice[]).filter((invoice) => balanceOf(invoice) > 0);
      const totalDue = toMoney(openInvoices.reduce((sum, invoice) => sum + balanceOf(invoice), 0));
      return { openInvoices, totalDue };
    },
    enabled: !!hospital?.id && !!patientId,
    // Someone is about to act on this figure, so it is read again each time a screen opens.
    staleTime: 0,
    ...NOW_OR_NEVER,
  });

  // A figure from before a failed re-read may be out of date, so it is not handed on.
  const balance = query.isError ? undefined : query.data;
  return {
    openInvoices: balance?.openInvoices,
    totalDue: balance?.totalDue,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

/** The server returns at most this many rows for one request. */
const PAGE = 1000;

/** How many invoices are open and what is owed on them, over the whole hospital. */
export function useInvoiceStats() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['invoices', hospital?.id, 'stats'],
    queryFn: async () => {
      let openCount = 0;
      let totalOutstanding = 0;
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from('invoices')
          .select('id, status, total, paid_amount')
          .eq('hospital_id', hospital!.id)
          .not('status', 'in', '(paid,cancelled)')
          .order('id')
          .range(from, from + PAGE - 1);
        if (error) throw error;
        for (const invoice of (data ?? []) as Pick<Invoice, 'status' | 'total' | 'paid_amount'>[]) {
          const balance = balanceOf(invoice);
          if (balance > 0) openCount += 1;
          totalOutstanding += balance;
        }
        if ((data?.length ?? 0) < PAGE) break;
      }
      return { openCount, totalOutstanding: toMoney(totalOutstanding) };
    },
    enabled: !!hospital?.id,
    staleTime: 60 * 1000,
  });
}

// ── Raising a bill ────────────────────────────────────────────────────────────

export interface NewInvoiceItem extends BillLine {
  description: string;
  item_type: string;
  /**
   * The lab order, prescription item or consultation this charge is for. It becomes the id of the
   * invoice item, so the database itself refuses to bill the same work twice.
   */
  sourceId?: string;
}

export interface NewInvoice {
  patientId: string;
  items: NewInvoiceItem[];
  discountPercent?: number;
  notes?: string;
  dueDate?: string;
}

export function useCreateInvoice() {
  const { hospital, profile, primaryRole } = useAuth();
  const queryClient = useQueryClient();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  // Invoices that were started, lost their items and could not be cancelled either.
  const unfinished = useRef(new Set<string>());

  return useMutation({
    ...NOW_OR_NEVER,
    mutationFn: async (bill: NewInvoice): Promise<Invoice> => {
      if (!hasPermission(primaryRole ?? undefined, 'billing:write'))
        throw new Error('You do not have permission to create invoices');
      requireConnection();
      if (!hospital?.id) throw new Error('No hospital context');
      if (bill.items.length === 0) throw new Error('Add at least one item.');

      for (const id of unfinished.current) {
        if (!(await cancelUnfinished(id)))
          throw new Error('The connection was lost. Nothing was billed. Try again.');
        unfinished.current.delete(id);
      }

      const sources = await readBilledSources(bill.items);
      const { data: invoiceNumber, error: numberError } = await supabase.rpc(
        'generate_invoice_number',
        { p_hospital_id: hospital.id }
      );
      if (numberError) throw new Error(`${reasonOf(numberError)} Nothing was billed.`);

      const totals = billTotals(bill.items, bill.discountPercent);
      const id = crypto.randomUUID();
      const giveUp = async (message: string): Promise<never> => {
        if (await cancelUnfinished(id)) throw new Error(`${message} Nothing was billed.`);
        unfinished.current.add(id);
        throw new Error(
          `${message} Invoice ${invoiceNumber} may be on the list without items. Create the invoice again here: that one is then cancelled first.`
        );
      };

      const { data: invoice, error: invoiceError } = await supabase
        .from('invoices')
        .insert({
          id,
          hospital_id: hospital.id,
          patient_id: bill.patientId,
          invoice_number: invoiceNumber,
          ...totals,
          notes: bill.notes,
          due_date: bill.dueDate,
          created_by: profile?.id,
          paid_amount: 0,
          // A full concession leaves nothing to collect.
          status: totals.total > 0 ? 'pending' : 'paid',
        })
        .select()
        .single();
      if (invoiceError) return giveUp(reasonOf(invoiceError));

      const rows = bill.items.map((item) => ({
        id: item.sourceId ?? crypto.randomUUID(),
        invoice_id: id,
        // `invoice_items` has no GST column, so the rate is kept in the text of the line.
        description: item.tax_percent
          ? `${item.description} (GST ${item.tax_percent}%)`
          : item.description,
        quantity: item.quantity,
        unit_price: item.unit_price,
        total: lineTotal(item),
        item_type: item.item_type || 'service',
      }));

      // An item on a cancelled invoice keeps its id, so it is moved to this one, not added again.
      const added = rows.filter((row) => !sources.onCancelled.has(row.id));
      const moved = rows.filter((row) => sources.onCancelled.has(row.id));
      if (added.length > 0) {
        const { error } = await supabase.from('invoice_items').insert(added);
        if (error?.code === DUPLICATE_KEY)
          return giveUp('Someone else billed one of these items a moment ago.');
        if (error) return giveUp(reasonOf(error));
      }
      for (const { id: itemId, ...row } of moved) {
        const { data, error } = await supabase
          .from('invoice_items')
          .update(row)
          .eq('id', itemId)
          .eq('invoice_id', sources.onCancelled.get(itemId)!)
          .select('id');
        if (error) return giveUp(reasonOf(error));
        if (data.length === 0) return giveUp(`${row.description} could not be put on it.`);
      }

      return invoice as Invoice;
    },
    onSuccess: (invoice, bill) => {
      if (invoice.status === 'paid') return;
      void triggerWorkflow({
        type: WORKFLOW_EVENT_TYPES.INVOICE_CREATED,
        sourceRole: 'receptionist',
        patientId: bill.patientId,
        data: {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoice_number,
          total: invoice.total,
        },
        priority: 'normal',
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['unbilled-charges'] });
    },
  });
}

/**
 * Takes back an invoice whose items were not saved. True when no such invoice counts any more.
 * A refused update changes no row and returns no error, so the row is asked for.
 */
async function cancelUnfinished(invoiceId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('invoices')
    .update({ status: 'cancelled', notes: 'Cancelled: its items were not saved.' })
    .eq('id', invoiceId)
    .select('id');
  if (error) return false;
  if (data.length > 0) return true;
  // No row changed: it never arrived, or the change was refused.
  const { data: left, error: readError } = await supabase
    .from('invoices')
    .select('id')
    .eq('id', invoiceId)
    .neq('status', 'cancelled');
  return !readError && left.length === 0;
}

/** Stops when one of these charges is already on an invoice that counts. */
async function readBilledSources(items: NewInvoiceItem[]) {
  const onCancelled = new Map<string, string>();
  const ids = items.flatMap((item) => (item.sourceId ? [item.sourceId] : []));
  if (ids.length === 0) return { onCancelled };

  const { data, error } = await supabase
    .from('invoice_items')
    .select('id, description, invoice_id, invoice:invoices(status, invoice_number)')
    .in('id', ids);
  if (error) throw new Error(`${reasonOf(error)} Nothing was billed.`);
  // A many-to-one embed is one object. The client does not know the foreign keys and types a list.
  const found = data as unknown as {
    id: string;
    description: string;
    invoice_id: string;
    invoice: { status: string; invoice_number: string } | null;
  }[];
  for (const item of found) {
    if (item.invoice?.status !== 'cancelled')
      throw new Error(
        `${item.description} is already on invoice ${item.invoice?.invoice_number ?? 'of this patient'}. Nothing was billed. Remove it here.`
      );
    onCancelled.set(item.id, item.invoice_id);
  }
  return { onCancelled };
}

// ── Taking a payment ──────────────────────────────────────────────────────────

/** The invoice and every payment on it, read in one statement so the two belong together. */
async function readAccount(invoiceId: string) {
  const { data, error } = await supabase
    .from('invoices')
    .select('id, hospital_id, total, paid_amount, status, payments(*)')
    .eq('id', invoiceId)
    .single();
  return { account: data as (Invoice & { payments: Payment[] }) | null, error };
}

const sumOf = (payments: Payment[]) =>
  toMoney(payments.reduce((sum, payment) => sum + Number(payment.amount), 0));

/**
 * What has been paid on an invoice. `payments` is the record of the money. `paid_amount` is a sum
 * that can lag behind it, when the update after a payment failed.
 */
export const paidOn = (invoice: Pick<Invoice, 'paid_amount' | 'payments'>): number =>
  Math.max(toMoney(Number(invoice.paid_amount)), sumOf(invoice.payments ?? []));

export interface PaymentRequest {
  invoiceId: string;
  /** Empty: only bring the invoice in line with the payments that are already stored. */
  parts: PaymentPart[];
  /**
   * Money the invoice counts as paid without a payment row (older records), as read before the
   * first attempt. Without it a second attempt could not tell that money from its own.
   */
  carried?: number;
}

export interface PaymentOutcome {
  /** The payments of this request that are in the database. Nothing else was taken. */
  saved: Payment[];
  /** False: the money is stored, but the invoice still shows the balance from before. */
  invoiceUpdated: boolean;
  /** What is still owed. `undefined` when it could not be read. */
  due?: number;
  /** Paid above the total, because two desks took money at the same moment. */
  over: number;
  /** Why something was not saved. */
  problem?: string;
}

/**
 * Stores each part once and then sets the invoice to the sum of its payments.
 *
 * The id of a part is the id of its payment, so sending the same request again never takes the
 * money twice: a part that is already stored is skipped, and the database refuses a second row.
 * The invoice is only changed if nobody else changed it since it was read; otherwise it is read
 * again.
 */
export function useRecordPayments() {
  const { hospital, profile, primaryRole } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    ...NOW_OR_NEVER,
    mutationFn: async ({
      invoiceId,
      parts,
      carried = 0,
    }: PaymentRequest): Promise<PaymentOutcome> => {
      if (!hasPermission(primaryRole ?? undefined, 'billing:write'))
        throw new Error('You do not have permission to record payments');
      requireConnection();
      if (!hospital?.id) throw new Error('No hospital context');

      const ids = new Set(parts.map((part) => part.id));
      const isMine = (payment: Payment) => ids.has(payment.id);

      const before = await readAccount(invoiceId);
      if (!before.account)
        throw new Error(`${reasonOf(before.error)} Nothing more was recorded. Try again.`);
      const { account } = before;
      if (account.status === 'cancelled')
        throw new Error('This invoice was cancelled. Nothing was recorded.');

      const stored = account.payments.filter(isMine);
      const missing = parts.filter((part) => !stored.some((payment) => payment.id === part.id));
      const paid = Math.max(account.paid_amount, toMoney(carried + sumOf(account.payments)));
      const due = Math.max(0, toMoney(account.total - paid));
      if (toMoney(missing.reduce((sum, part) => sum + part.amount, 0)) > due)
        throw new Error(
          `Only ${formatCurrency(due)} is due now: another payment was recorded in the meantime. Nothing more was recorded.`
        );
      const sameReference = missing.find((part) =>
        account.payments.some(
          (payment) =>
            !isMine(payment) &&
            !!part.reference &&
            payment.payment_method === part.method &&
            payment.reference_number === part.reference
        )
      );
      if (sameReference)
        throw new Error(
          `${methodLabel(sameReference.method)} reference ${sameReference.reference} is already on this invoice. Nothing more was recorded.`
        );

      const saved = [...stored];
      let problem: string | undefined;
      for (const part of missing) {
        const { data, error } = await supabase
          .from('payments')
          .insert({
            id: part.id,
            hospital_id: hospital.id,
            invoice_id: invoiceId,
            amount: part.amount,
            payment_method: part.method,
            reference_number: part.reference ?? null,
            notes: part.notes ?? null,
            received_by: profile?.id,
          })
          .select()
          .single();
        if (data) saved.push(data as Payment);
        // Refused as a duplicate: an earlier attempt did arrive. It is read back below.
        else if (error?.code !== DUPLICATE_KEY) {
          problem = reasonOf(error);
          break;
        }
      }

      const settled = await settle(invoiceId, isMine, carried, saved);
      // A payment whose answer was lost can still have arrived.
      const isComplete = settled.saved.length === parts.length;
      return { ...settled, problem: isComplete ? undefined : problem };
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['payment-plans'] });
      void queryClient.invalidateQueries({ queryKey: ['receptionist-stats'] });
    },
  });
}

/** Sets `paid_amount` and `status` from the payments that are stored. */
async function settle(
  invoiceId: string,
  isMine: (payment: Payment) => boolean,
  carried: number,
  known: Payment[]
): Promise<Omit<PaymentOutcome, 'problem'>> {
  let saved = known;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { account } = await readAccount(invoiceId);
    if (!account) break;
    saved = account.payments.filter(isMine);
    const paid = Math.max(account.paid_amount, toMoney(carried + sumOf(account.payments)));
    const due = Math.max(0, toMoney(account.total - paid));
    const over = Math.max(0, toMoney(paid - account.total));
    const status: InvoiceStatus =
      account.status === 'cancelled'
        ? 'cancelled'
        : due === 0
          ? 'paid'
          : paid > 0
            ? 'partial'
            : 'pending';
    if (paid === account.paid_amount && status === account.status)
      return { saved, invoiceUpdated: true, due, over };

    const { data, error } = await supabase
      .from('invoices')
      .update({ paid_amount: paid, status })
      .eq('id', invoiceId)
      .eq('paid_amount', account.paid_amount)
      .select('id');
    if (error) return { saved, invoiceUpdated: false, due, over };
    if (data?.length) return { saved, invoiceUpdated: true, due, over };
    // Someone else changed the invoice between the read and the update.
  }
  return { saved, invoiceUpdated: false, over: 0 };
}

// ── Live updates ──────────────────────────────────────────────────────────────

export function useBillingRealtime() {
  const { hospital } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!hospital?.id) return;
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ['invoices'] });

    const channel = supabase.channel('billing-realtime');
    for (const table of ['invoices', 'payments'])
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `hospital_id=eq.${hospital.id}` },
        refresh
      );
    channel.subscribe();

    return () => {
      void channel.unsubscribe();
    };
  }, [hospital?.id, queryClient]);
}
