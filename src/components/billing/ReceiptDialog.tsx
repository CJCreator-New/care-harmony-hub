import { format } from 'date-fns';
import { Printer } from 'lucide-react';

import { MoneyLines } from '@/components/billing/MoneySummary';
import { DataError } from '@/components/common/DataStatus';
import { fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { paidOn, useInvoice, type Invoice } from '@/hooks/useBilling';
import { methodLabel, toMoney } from '@/lib/clinical/billingMath';
import { formatCurrency } from '@/lib/format';

const moment = (value: string) => format(new Date(value), 'd MMM yyyy, HH:mm');

/** Only what the hospital has entered about itself. A line without data is left out. */
function HospitalDetails() {
  const { hospital } = useAuth();
  if (!hospital) return null;
  const town = [hospital.city, hospital.state].filter(Boolean).join(', ');
  const lines = [
    [hospital.address, [town, hospital.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    [hospital.phone && `Phone ${hospital.phone}`, hospital.email].filter(Boolean).join(', '),
    hospital.license_number && `Registration ${hospital.license_number}`,
  ].filter(Boolean);
  return (
    <div className="min-w-0 flex-1 basis-60">
      <h3 className="break-words text-lg font-semibold">{hospital.name}</h3>
      {lines.map((line) => (
        <p key={line} className="break-words text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  );
}

function Receipt({ invoice }: { invoice: Invoice }) {
  const paid = paidOn(invoice);
  const balance = invoice.status === 'cancelled' ? 0 : Math.max(0, toMoney(invoice.total - paid));
  const items = invoice.items ?? [];
  const payments = [...(invoice.payments ?? [])].sort((a, b) =>
    a.created_at.localeCompare(b.created_at)
  );
  return (
    <article
      aria-label={`${paid > 0 ? 'Receipt' : 'Bill'} for invoice ${invoice.invoice_number}`}
      className="space-y-5 rounded-xl border p-4 text-sm sm:p-6 print:rounded-none print:border-0 print:p-0"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 border-b pb-4">
        <HospitalDetails />
        <div>
          <p className="font-semibold">
            {invoice.status === 'cancelled'
              ? 'Cancelled invoice'
              : paid === 0
                ? 'Invoice'
                : 'Invoice and receipt'}
          </p>
          <p className="identifier break-all">{invoice.invoice_number}</p>
          <p className="text-muted-foreground">{moment(invoice.created_at)}</p>
        </div>
      </div>

      <div>
        <p className="text-muted-foreground">Patient</p>
        <p className="break-words font-semibold">
          {invoice.patient ? fullName(invoice.patient) : 'Name not available'}
        </p>
        {invoice.patient && (
          <p>
            <span className="identifier">{invoice.patient.mrn}</span>
          </p>
        )}
      </div>

      <section aria-labelledby="receipt-charges" className="space-y-2">
        <h4 id="receipt-charges" className="font-semibold">
          Charges
        </h4>
        {items.length > 0 ? (
          <ul className="divide-y border-y">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap justify-between gap-x-4 py-2 print:break-inside-avoid"
              >
                <div className="min-w-0 flex-1 basis-40">
                  <p className="break-words font-medium">{item.description}</p>
                  <p className="tabular-nums text-muted-foreground">
                    {item.quantity} × {formatCurrency(item.unit_price)}
                  </p>
                </div>
                <p className="ml-auto font-medium tabular-nums">{formatCurrency(item.total)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p>The items of this invoice were not recorded.</p>
        )}
      </section>

      <div className="ml-auto max-w-sm print:break-inside-avoid">
        <MoneyLines
          lines={[
            { label: 'Subtotal', value: invoice.subtotal },
            ...(invoice.discount > 0 ? [{ label: 'Discount', value: -invoice.discount }] : []),
            ...(invoice.tax > 0 ? [{ label: 'GST', value: invoice.tax }] : []),
            { label: 'Total', value: invoice.total, isTotal: true },
            { label: 'Paid', value: paid },
            { label: 'Still to pay', value: balance, isTotal: true },
          ]}
        />
      </div>

      {payments.length > 0 && (
        <section aria-labelledby="receipt-payments" className="space-y-2 print:break-inside-avoid">
          <h4 id="receipt-payments" className="font-semibold">
            Payments received
          </h4>
          <ul className="divide-y border-y">
            {payments.map((payment) => (
              <li key={payment.id} className="flex flex-wrap justify-between gap-x-4 py-2">
                <div className="min-w-0">
                  <p className="font-medium">{methodLabel(payment.payment_method)}</p>
                  <p className="text-muted-foreground">
                    {moment(payment.created_at)}
                    {payment.reference_number && (
                      <>
                        , ref.{' '}
                        <span className="identifier break-all">{payment.reference_number}</span>
                      </>
                    )}
                    {payment.receiver && <>, received by {fullName(payment.receiver)}</>}
                  </p>
                </div>
                <p className="ml-auto font-medium tabular-nums">{formatCurrency(payment.amount)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex justify-end pt-6 print:break-inside-avoid">
        <p className="w-44 border-t border-dashed border-border-strong pt-1">Signature</p>
      </div>
    </article>
  );
}

interface ReceiptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoiceId: string | null | undefined;
}

/** The invoice with its items and payments, read again so that it shows what is stored. */
export function ReceiptDialog({ open, onOpenChange, invoiceId }: ReceiptDialogProps) {
  const { data: invoice, isError, isFetching, refetch } = useInvoice(open ? invoiceId : null);
  // Paper stays, so an older copy is not printed while the current one is on its way.
  const isReady = !!invoice && !isError && !isFetching;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl print:static print:m-0 print:block print:max-h-none print:max-w-none print:overflow-visible print:border-0 print:p-0 print:shadow-none">
        {/* On paper: only this dialog, without its buttons, in black on white in either theme. A
            dialog under this one is hidden from screen readers, and that is how it is told apart. */}
        <style media="print">{`
          body > *:not([role="dialog"]), body > [aria-hidden="true"] { display: none !important; }
          body > [role="dialog"], body > [role="dialog"] * {
            color: #000 !important; background: #fff !important; border-color: #999 !important;
          }
          body > [role="dialog"] > button { display: none !important; }
        `}</style>
        <DialogHeader className="print:hidden">
          <DialogTitle>
            {invoice && paidOn(invoice) === 0 ? 'Bill' : 'Bill and receipt'}
          </DialogTitle>
          <DialogDescription>
            {isError
              ? 'It cannot be printed until it has been read.'
              : 'Check the name before you hand it over.'}
          </DialogDescription>
        </DialogHeader>
        {isError ? (
          <DataError resource="this invoice" onRetry={() => void refetch()} />
        ) : invoice ? (
          <Receipt invoice={invoice} />
        ) : (
          <div role="status" aria-label="Loading the invoice">
            <Skeleton className="h-96 rounded-xl" />
          </div>
        )}
        <DialogFooter className="print:hidden">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button disabled={!isReady} onClick={() => window.print()}>
            <Printer />
            Print or save as PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
