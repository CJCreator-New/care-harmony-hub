import { useState } from 'react';
import { CircleCheck, Plus } from 'lucide-react';

import type { BillPatient } from '@/components/billing/ChosenPatient';
import { NewInvoiceDialog } from '@/components/billing/NewInvoiceDialog';
import { PaymentDialog } from '@/components/billing/PaymentDialog';
import { DataError } from '@/components/common/DataStatus';
import { formatDay } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { balanceOf, usePatientBalance } from '@/hooks/useBilling';
import { useUnbilledCharges } from '@/hooks/useUnbilledCharges';
import { formatCurrency } from '@/lib/format';

/** "3 items are not billed yet", or nothing while that is unknown. */
function UnbilledLine({ patientId }: { patientId: string }) {
  const { data, isError, isPending, refetch } = useUnbilledCharges(patientId);
  if (isError || data?.failed.length)
    return (
      <DataError resource="everything that is not billed yet" onRetry={() => void refetch()} />
    );
  const done = (data?.charges ?? []).filter((charge) => charge.isDone && !charge.maybeOn).length;
  return (
    <p className="text-sm text-muted-foreground">
      {isPending
        ? 'Looking for work that is not billed yet.'
        : data?.isHidden
          ? 'The front desk cannot see work that is not billed yet. Ask before the patient leaves.'
          : done === 0
            ? 'All finished work of the last 90 days is on an invoice.'
            : `${done} finished ${done === 1 ? 'item is' : 'items are'} not billed yet.`}
    </p>
  );
}

/** What one patient owes, with the payment one press away. Used wherever the desk takes money. */
export function PatientBill({ patient }: { patient: BillPatient }) {
  const { openInvoices, totalDue, isError, refetch } = usePatientBalance(patient.id);
  const [payFor, setPayFor] = useState<string | null>(null);
  const [isBilling, setIsBilling] = useState(false);

  return (
    <div className="space-y-4">
      {isError ? (
        <DataError resource="what this patient owes" onRetry={() => void refetch()} />
      ) : !openInvoices ? (
        <div role="status" aria-label="Loading what this patient owes" className="space-y-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-16" />
        </div>
      ) : openInvoices.length === 0 ? (
        <p className="flex items-center gap-2 text-sm font-medium">
          <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
          No unpaid invoice
        </p>
      ) : (
        <section aria-label="Unpaid invoices" className="space-y-2">
          <p className="flex flex-wrap justify-between gap-x-4 font-semibold">
            <span>Total due</span>
            <span className="tabular-nums">{formatCurrency(totalDue)}</span>
          </p>
          <ul className="divide-y rounded-xl border text-sm">
            {openInvoices.map((invoice) => (
              <li
                key={invoice.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5"
              >
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block font-medium tabular-nums">
                    {formatCurrency(balanceOf(invoice))}
                  </span>
                  <span className="text-muted-foreground">
                    <span className="identifier break-all">{invoice.invoice_number}</span>,{' '}
                    {formatDay(invoice.created_at)}
                  </span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPayFor(invoice.id)}
                >
                  Take payment<span className="sr-only"> for invoice {invoice.invoice_number}</span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <UnbilledLine patientId={patient.id} />
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => setIsBilling(true)}>
          <Plus />
          New invoice
        </Button>
      </div>

      <NewInvoiceDialog open={isBilling} onOpenChange={setIsBilling} patient={patient} />
      <PaymentDialog
        open={!!payFor}
        onOpenChange={(next) => !next && setPayFor(null)}
        invoiceId={payFor}
      />
    </div>
  );
}
