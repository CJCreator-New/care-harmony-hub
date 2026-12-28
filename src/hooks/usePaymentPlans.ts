import { addMonths, addWeeks, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { balanceOf, NOW_OR_NEVER, requireConnection, type Invoice } from '@/hooks/useBilling';
import { supabase } from '@/integrations/supabase/client';
import { toMoney } from '@/lib/clinical/billingMath';
import { hasPermission } from '@/lib/permissions';

export type Frequency = 'weekly' | 'bi_weekly' | 'monthly';

export const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: 'weekly', label: 'Every week' },
  { value: 'bi_weekly', label: 'Every 2 weeks' },
  { value: 'monthly', label: 'Every month' },
];

export interface PaymentPlan {
  id: string;
  patient_id: string;
  invoice_id: string | null;
  total_amount: number;
  remaining_balance: number;
  installment_amount: number;
  installment_frequency: string;
  total_installments: number;
  status: string;
  created_at: string;
  patient: { first_name: string; last_name: string; mrn: string } | null;
  invoice: Pick<Invoice, 'id' | 'invoice_number' | 'total' | 'paid_amount' | 'status'> | null;
}

/** Rounded up to a paisa, so that the instalments never add up to less than the balance. */
export const instalmentOf = (balance: number, count: number) =>
  Math.ceil(toMoney(balance * 100) / count - 1e-6) / 100;

export const dueDateOf = (start: Date, frequency: string, instalment: number) =>
  frequency === 'monthly'
    ? addMonths(start, instalment)
    : addWeeks(start, instalment * (frequency === 'bi_weekly' ? 2 : 1));

/**
 * Where a plan stands. The payments on its invoice decide that, so money taken at any desk counts
 * and nothing has to be entered twice.
 */
export function planProgress(plan: PaymentPlan, today = new Date()) {
  // Older plans kept their own count of what was collected. That money is not in `payments`.
  const collectedInPlan = toMoney(plan.total_amount - plan.remaining_balance);
  if (!plan.invoice)
    return {
      remaining: plan.remaining_balance,
      paidInstalments: null,
      nextDue: null,
      daysOverdue: 0,
      isOver: plan.status !== 'active' || plan.remaining_balance <= 0,
      notOnInvoice: Math.max(0, collectedInPlan),
    };

  const remaining = Math.min(balanceOf(plan.invoice), plan.total_amount);
  const paid = toMoney(plan.total_amount - remaining);
  const isOver = remaining === 0 || plan.status === 'cancelled';
  const paidInstalments =
    remaining === 0
      ? plan.total_installments
      : Math.min(plan.total_installments - 1, Math.floor(paid / plan.installment_amount + 1e-6));
  const nextDue = isOver
    ? null
    : dueDateOf(parseISO(plan.created_at), plan.installment_frequency, paidInstalments + 1);
  return {
    remaining,
    paidInstalments,
    nextDue,
    daysOverdue: nextDue ? Math.max(0, differenceInCalendarDays(today, nextDue)) : 0,
    isOver,
    notOnInvoice: Math.max(0, toMoney(collectedInPlan - paid)),
  };
}

export function usePaymentPlans() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['payment-plans', hospital?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('payment_plans')
        .select(
          '*, patient:patients(first_name, last_name, mrn), invoice:invoices(id, invoice_number, total, paid_amount, status)'
        )
        .eq('hospital_id', hospital!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as PaymentPlan[];
    },
    enabled: !!hospital?.id,
  });
}

export function useCreatePaymentPlan() {
  const { hospital, profile, primaryRole } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    ...NOW_OR_NEVER,
    mutationFn: async (plan: {
      patientId: string;
      invoice: Pick<Invoice, 'id' | 'total' | 'paid_amount' | 'status'>;
      frequency: Frequency;
      count: number;
      notes?: string;
    }) => {
      if (!hasPermission(primaryRole ?? undefined, 'billing:write'))
        throw new Error('You do not have permission to set up a payment plan.');
      requireConnection();
      if (!hospital?.id) throw new Error('No hospital context');

      const { data: existing, error: readError } = await supabase
        .from('payment_plans')
        .select('id')
        .eq('invoice_id', plan.invoice.id)
        .eq('status', 'active')
        .limit(1);
      if (readError) throw readError;
      if (existing.length > 0) throw new Error('This invoice already has a payment plan.');

      const balance = balanceOf(plan.invoice);
      const { error } = await supabase.from('payment_plans').insert({
        hospital_id: hospital.id,
        patient_id: plan.patientId,
        invoice_id: plan.invoice.id,
        total_amount: balance,
        remaining_balance: balance,
        installment_amount: instalmentOf(balance, plan.count),
        installment_frequency: plan.frequency,
        total_installments: plan.count,
        paid_installments: 0,
        next_due_date: format(dueDateOf(new Date(), plan.frequency, 1), 'yyyy-MM-dd'),
        notes: plan.notes,
        created_by: profile?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['payment-plans'] }),
  });
}
