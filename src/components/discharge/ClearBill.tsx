import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import { DataError } from '@/components/common/DataStatus';
import { formatDay } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { balanceOf, usePatientBalance } from '@/hooks/useBilling';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/format';
import { useDischargeActions } from '@/modules/discharge-pipeline';
import {
  DischargePatient,
  NotSaved,
  ReasonField,
  SendBack,
  type StepProps,
} from './DischargeDialogParts';
import { isReason, useStep } from './useStep';

/** Nothing owed is not the same as billed: a patient without any invoice was never billed. */
function useHasInvoice(patientId: string) {
  const { hospital } = useAuth();
  return useQuery({
    queryKey: ['invoices', hospital?.id, 'patient-has-any', patientId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from('invoices')
        .select('id', { count: 'exact', head: true })
        .eq('hospital_id', hospital!.id)
        .eq('patient_id', patientId)
        .neq('status', 'cancelled');
      if (error) throw error;
      return (count ?? 0) > 0;
    },
    enabled: !!hospital?.id,
    staleTime: 0,
  });
}

/** Billing clears a discharge: at ₹0 due, or with a written reason. The server checks the amount again. */
export function ClearBill({ discharge, onDone, onCancel }: StepProps & { onCancel: () => void }) {
  const { clear, isPending } = useDischargeActions();
  const { error, run } = useStep(onDone);
  const balance = usePatientBalance(discharge.patient_id);
  const hasInvoice = useHasInvoice(discharge.patient_id);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [isSendingBack, setIsSendingBack] = useState(false);

  if (isSendingBack) {
    return (
      <SendBack
        discharge={discharge}
        onDone={onDone}
        onBack={() => setIsSendingBack(false)}
        hint="For example, the insurer does not pay for one of the medicines."
      />
    );
  }

  const isError = balance.isError || hasInvoice.isError;
  const isKnown = !isError && balance.totalDue !== undefined && hasInvoice.data !== undefined;
  const due = balance.totalDue ?? 0;
  const needsReason = isKnown && (due > 0 || !hasInvoice.data);
  const { patient } = discharge;

  const submit = () => {
    setTried(true);
    if (!isKnown || (needsReason && !isReason(reason))) return;
    void run(
      () =>
        clear(
          discharge.id,
          { openInvoices: (balance.openInvoices ?? []).map((invoice) => invoice.invoice_number) },
          needsReason ? reason.trim() : undefined
        ),
      due > 0 ? `Bill cleared with ${formatCurrency(due)} still due` : 'Bill cleared'
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Clear the bill</DialogTitle>
        <DialogDescription>
          The patient can leave when nothing is due, or when you write why they may leave without
          paying.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-6">
        <DischargePatient
          discharge={discharge}
          facts={[
            { label: 'Insurer', value: patient?.insurance_provider || 'None on record' },
            {
              label: 'Policy number',
              value: patient?.insurance_policy_number ? (
                <span className="identifier">{patient.insurance_policy_number}</span>
              ) : (
                'None on record'
              ),
            },
          ]}
        />

        {isError ? (
          <DataError
            resource="this patient's invoices"
            onRetry={() => {
              void balance.refetch();
              void hasInvoice.refetch();
            }}
          />
        ) : !isKnown ? (
          <Skeleton className="h-28 rounded-xl" role="status" aria-label="Loading invoices" />
        ) : (
          <section aria-labelledby="discharge-invoices" className="space-y-2">
            <h3 id="discharge-invoices" className="text-base font-semibold">
              Still to pay
            </h3>
            <dl className="divide-y rounded-xl border text-sm">
              {balance.openInvoices?.map((invoice) => (
                <div key={invoice.id} className="flex items-start justify-between gap-4 px-4 py-3">
                  <dt className="min-w-0">
                    <span className="identifier block font-medium">{invoice.invoice_number}</span>
                    <span className="block text-muted-foreground">
                      {formatDay(invoice.created_at)}
                      {invoice.paid_amount > 0 &&
                        `, ${formatCurrency(invoice.paid_amount)} of ${formatCurrency(invoice.total)} paid`}
                    </span>
                  </dt>
                  <dd className="shrink-0 tabular-nums">{formatCurrency(balanceOf(invoice))}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 px-4 py-3 font-semibold">
                <dt>Total due</dt>
                <dd className="shrink-0 text-xl tabular-nums">{formatCurrency(due)}</dd>
              </div>
            </dl>
            <p className="text-sm text-muted-foreground">
              {hasInvoice.data
                ? 'Only charges that are on an invoice are counted.'
                : 'This patient has no invoice at all. Check whether something still has to be billed.'}
            </p>
            {(due > 0 || !hasInvoice.data) && (
              <Button asChild variant="outline">
                <Link to={`/billing?patient=${discharge.patient_id}`}>
                  {due > 0 ? 'Take a payment' : 'Open billing'}
                </Link>
              </Button>
            )}
          </section>
        )}

        {needsReason && (
          <ReasonField
            id="discharge-bill-reason"
            label={
              due > 0
                ? `Why may the patient leave with ${formatCurrency(due)} due?`
                : 'Why is there no invoice?'
            }
            value={reason}
            onValueChange={setReason}
            hint="For example, the insurer pays later, or an administrator agreed. This stays in the record."
            showError={tried}
          />
        )}
        <NotSaved error={error} />
      </div>
      <DialogFooter className="sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setIsSendingBack(true)}
          disabled={isPending}
        >
          Send back
        </Button>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button type="button" onClick={submit} loading={isPending} disabled={!isKnown}>
            {due > 0 ? `Clear with ${formatCurrency(due)} due` : 'Clear the bill'}
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
