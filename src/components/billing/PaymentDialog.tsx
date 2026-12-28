import { useEffect, useRef, useState } from 'react';
import { CircleCheck, HandCoins, Plus, Printer, Trash2, TriangleAlert } from 'lucide-react';

import { AmountDue, MoneyLines } from '@/components/billing/MoneySummary';
import { ReceiptDialog } from '@/components/billing/ReceiptDialog';
import { DataError } from '@/components/common/DataStatus';
import { fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import {
  paidOn,
  useInvoice,
  useRecordPayments,
  type Invoice,
  type Payment,
  type PaymentOutcome,
} from '@/hooks/useBilling';
import {
  methodLabel,
  PAYMENT_METHODS,
  splitPayment,
  toMoney,
  type PaymentMethod,
} from '@/lib/clinical/billingMath';
import { formatCurrency } from '@/lib/format';

const METHODS = PAYMENT_METHODS.map(({ value, label }) => ({ value, label }));

/** Read after the amount on the button: "Record ₹500.00 in cash". */
const HOW_PAID: Record<PaymentMethod, string> = {
  cash: 'in cash',
  upi: 'by UPI',
  card: 'by card',
  insurance: 'from insurance',
};

/** A row of the form. The amount stays text while someone types it. */
interface Row {
  id: string;
  method: PaymentMethod;
  amount: string;
  reference: string;
}

const newRow = (method: PaymentMethod, amount: number, reference = ''): Row => ({
  id: crypto.randomUUID(),
  method,
  amount: amount > 0 ? String(amount) : '',
  reference,
});

/** What the form starts with. By default: everything that is due, in cash. */
export interface PaymentStart {
  /** For example one instalment. */
  amount?: number;
  method?: PaymentMethod;
  reference?: string;
}

const sumOfPayments = (invoice: Invoice) =>
  (invoice.payments ?? []).reduce((sum, payment) => sum + Number(payment.amount), 0);

const SavedPayments = ({ payments }: { payments: Payment[] }) => (
  <ul aria-label="Saved payments" className="divide-y border-y text-sm">
    {payments.map((payment) => (
      <li key={payment.id} className="flex flex-wrap justify-between gap-x-4 py-2">
        <span className="min-w-0">
          {methodLabel(payment.payment_method)}
          {payment.reference_number && (
            <span className="text-muted-foreground">
              , ref. <span className="identifier break-all">{payment.reference_number}</span>
            </span>
          )}
        </span>
        <span className="ml-auto font-medium tabular-nums">{formatCurrency(payment.amount)}</span>
      </li>
    ))}
  </ul>
);

interface PaymentFormProps {
  invoice: Invoice;
  start?: PaymentStart;
  /** Called after each attempt that stored something, with what it stored. */
  onSaved?: (payments: Payment[]) => void;
  onBusyChange: (isBusy: boolean) => void;
  onClose: () => void;
  onReceipt: () => void;
}

function PaymentForm({
  invoice,
  start = {},
  onSaved,
  onBusyChange,
  onClose,
  onReceipt,
}: PaymentFormProps) {
  const record = useRecordPayments();
  // Paid money without a payment row, as it was before anything was recorded here.
  const [carried] = useState(() =>
    Math.max(0, toMoney(Number(invoice.paid_amount) - sumOfPayments(invoice)))
  );
  const [outcome, setOutcome] = useState<PaymentOutcome | null>(null);
  const [saved, setSaved] = useState<Payment[]>([]);
  const [change, setChange] = useState(0);
  const [error, setError] = useState<string>();
  const [tried, setTried] = useState(false);

  // The invoice is read again after every attempt, so a payment from another desk counts too.
  const paidNow = Math.max(
    paidOn(invoice),
    toMoney(carried + sumOfPayments(invoice)),
    outcome?.due === undefined ? 0 : toMoney(invoice.total - outcome.due)
  );
  const due = invoice.status === 'cancelled' ? 0 : Math.max(0, toMoney(invoice.total - paidNow));
  const [rows, setRows] = useState<Row[]>(() =>
    due > 0
      ? [newRow(start.method ?? 'cash', Math.min(start.amount || due, due), start.reference)]
      : []
  );
  const split = splitPayment(
    due,
    rows.map((row) => ({ ...row, amount: parseFloat(row.amount) || 0 }))
  );

  const allSaved = !!outcome && rows.length === 0;
  const isDone = allSaved && outcome.invoiceUpdated;
  const summaryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isDone) summaryRef.current?.focus();
  }, [isDone]);

  const edit = (id: string, next: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...next } : row)));

  const send = async (parts: typeof split.parts) => {
    setError(undefined);
    onBusyChange(true);
    try {
      const result = await record.mutateAsync({ invoiceId: invoice.id, parts, carried });
      const savedIds = new Set(result.saved.map((payment) => payment.id));
      setOutcome(result);
      setSaved((current) => [...current, ...result.saved]);
      setRows((current) => current.filter((row) => !savedIds.has(row.id)));
      if (savedIds.size === parts.length) setTried(false);
      // Only for cash that is really stored, and it stays on screen while another part is retried.
      const back = parts
        .filter((part) => savedIds.has(part.id))
        .reduce((sum, part) => {
          const handedOver = parseFloat(rows.find((row) => row.id === part.id)?.amount ?? '');
          return sum + Math.max(0, (handedOver || 0) - part.amount);
        }, 0);
      setChange((current) => toMoney(current + back));
      if (result.saved.length > 0) onSaved?.(result.saved);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      onBusyChange(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (split.problem) {
      const { lineId, field } = split.problem;
      document.getElementById(`${lineId}-${field}`)?.focus();
      return;
    }
    void send(split.parts);
  };

  const who = (
    <>
      {invoice.patient ? fullName(invoice.patient) : 'Patient name not available'}
      {invoice.patient && (
        <>
          , <span className="identifier">{invoice.patient.mrn}</span>
        </>
      )}
    </>
  );

  if (isDone) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{saved.length ? 'Payment saved' : 'Invoice updated'}</DialogTitle>
          <DialogDescription>
            {who}, invoice <span className="identifier">{invoice.invoice_number}</span>
          </DialogDescription>
        </DialogHeader>
        <div ref={summaryRef} tabIndex={-1} role="status" className="space-y-4 outline-none">
          {saved.length > 0 && <SavedPayments payments={saved} />}
          {change > 0 && (
            <Alert variant="warning" role="note">
              <HandCoins />
              <AlertTitle>Give {formatCurrency(change)} change</AlertTitle>
            </Alert>
          )}
          {due > 0 ? (
            <MoneyLines lines={[{ label: 'Still to pay', value: due, isTotal: true }]} />
          ) : (
            <p className="flex items-center gap-2 text-sm font-medium">
              <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
              Paid in full
            </p>
          )}
          {outcome.over > 0 && (
            <Alert variant="destructive">
              <TriangleAlert />
              <AlertTitle>{formatCurrency(outcome.over)} too much was paid</AlertTitle>
              <AlertDescription>
                Another desk recorded a payment at the same moment. Compare both receipts and tell
                an administrator.
              </AlertDescription>
            </Alert>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onReceipt}>
            <Printer />
            Open the receipt
          </Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </>
    );
  }

  const isPending = record.isPending;
  // The money is there, but the invoice lags behind: after a failed update, now or earlier.
  const lagsBehind =
    allSaved || (due === 0 && invoice.status !== 'paid' && invoice.status !== 'cancelled');

  return (
    <form onSubmit={submit} className="grid min-w-0 gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>Take a payment</DialogTitle>
        <DialogDescription>{who}</DialogDescription>
      </DialogHeader>

      <AmountDue label="Still to pay" amount={due}>
        Invoice <span className="identifier">{invoice.invoice_number}</span>, total{' '}
        {formatCurrency(invoice.total)}
      </AmountDue>

      {saved.length > 0 && <SavedPayments payments={saved} />}

      {lagsBehind ? (
        <Alert variant="warning">
          <TriangleAlert />
          <AlertTitle>
            {saved.length > 0
              ? 'The payment is saved. Do not take it again'
              : 'The payments on this invoice already cover it'}
          </AlertTitle>
          <AlertDescription>
            The invoice still shows the balance from before. Update it now.
          </AlertDescription>
        </Alert>
      ) : due === 0 ? (
        <p className="text-sm">
          {invoice.status === 'cancelled'
            ? 'This invoice was cancelled. Nothing is due.'
            : 'Nothing is due on this invoice.'}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="divide-y">
            {rows.map((row, index) => {
              const { reference } = PAYMENT_METHODS.find(({ value }) => value === row.method)!;
              const problem = tried && split.problem?.lineId === row.id ? split.problem : undefined;
              const isSplit = rows.length > 1;
              return (
                <fieldset
                  key={row.id}
                  disabled={isPending}
                  className="min-w-0 space-y-3 py-4 first:pt-0 last:pb-0"
                >
                  <legend className="sr-only">Payment {index + 1}</legend>
                  {isSplit && (
                    <div className="flex items-center justify-between gap-4">
                      <p className="text-sm font-medium" aria-hidden="true">
                        Payment {index + 1}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setRows(rows.filter(({ id }) => id !== row.id))}
                      >
                        <Trash2 />
                        Remove<span className="sr-only"> payment {index + 1}</span>
                      </Button>
                    </div>
                  )}
                  <div className="space-y-2">
                    <p className="text-sm font-medium" aria-hidden="true">
                      Paid with
                    </p>
                    <SegmentedControl
                      label={`Paid with, payment ${index + 1}`}
                      className="flex-wrap"
                      value={row.method}
                      onValueChange={(method) => edit(row.id, { method })}
                      options={METHODS}
                    />
                  </div>
                  <div className="grid items-start gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor={`${row.id}-amount`}>Amount received (₹)</Label>
                      <Input
                        id={`${row.id}-amount`}
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        className="tabular-nums"
                        aria-required="true"
                        aria-invalid={problem?.field === 'amount'}
                        aria-describedby={`${row.id}-amount-help`}
                        value={row.amount}
                        onChange={(event) => edit(row.id, { amount: event.target.value })}
                      />
                      <p
                        id={`${row.id}-amount-help`}
                        className={
                          problem?.field === 'amount' ? 'text-sm text-destructive' : 'sr-only'
                        }
                      >
                        {problem?.field === 'amount' ? problem.message : 'In rupees'}
                      </p>
                    </div>
                    {reference && (
                      <div className="space-y-2">
                        <Label htmlFor={`${row.id}-reference`}>
                          {reference.label}
                          {!reference.required && ' (optional)'}
                        </Label>
                        <Input
                          id={`${row.id}-reference`}
                          className="identifier"
                          autoComplete="off"
                          aria-required={reference.required}
                          aria-invalid={problem?.field === 'reference'}
                          aria-describedby={`${row.id}-reference-help`}
                          value={row.reference}
                          onChange={(event) => edit(row.id, { reference: event.target.value })}
                        />
                        <p
                          id={`${row.id}-reference-help`}
                          className={
                            problem?.field === 'reference'
                              ? 'text-sm text-destructive'
                              : 'text-xs text-muted-foreground'
                          }
                        >
                          {problem?.field === 'reference' ? problem.message : reference.hint}
                        </p>
                      </div>
                    )}
                  </div>
                </fieldset>
              );
            })}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPending}
            onClick={() => setRows([...rows, newRow('upi', split.remaining)])}
          >
            <Plus />
            Add another way of paying
          </Button>
          <div aria-live="polite" className="space-y-3">
            {(split.remaining > 0 || rows.length > 1) && (
              <MoneyLines
                lines={[
                  { label: 'Recorded now', value: split.applied },
                  { label: 'Still to pay after this', value: split.remaining, isTotal: true },
                ]}
              />
            )}
            {change + split.change > 0 && (
              <Alert variant="warning" role="note">
                <HandCoins />
                <AlertTitle>Give {formatCurrency(change + split.change)} change</AlertTitle>
                {split.change > 0 && (
                  <AlertDescription>
                    Only {formatCurrency(split.applied)} is recorded against the invoice.
                  </AlertDescription>
                )}
              </Alert>
            )}
          </div>
        </div>
      )}

      {(error || (outcome?.problem && !allSaved)) && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>
            {!error && saved.length > 0 ? 'Only the payments listed above were saved' : 'Not saved'}
          </AlertTitle>
          <AlertDescription>
            {error ??
              `${outcome?.problem} Record again when you are ready: what is saved is never taken twice.`}
          </AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
          {saved.length > 0 || due === 0 ? 'Close' : 'Cancel'}
        </Button>
        {lagsBehind ? (
          <Button type="button" onClick={() => void send([])} loading={isPending}>
            Update the invoice
          </Button>
        ) : (
          due > 0 && (
            <Button type="submit" loading={isPending}>
              Record {formatCurrency(split.applied)}
              {rows.length === 1 && ` ${HOW_PAID[rows[0].method]}`}
            </Button>
          )
        )}
      </DialogFooter>
    </form>
  );
}

interface PaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoiceId: string | null | undefined;
  start?: PaymentStart;
  onSaved?: (payments: Payment[]) => void;
}

/** Mounted each time the dialog opens, so the form starts from an invoice read after that. */
function PaymentContent({
  invoiceId,
  ...form
}: { invoiceId: string | null | undefined } & Omit<PaymentFormProps, 'invoice'>) {
  const [openedAt] = useState(() => Date.now());
  const { data: invoice, dataUpdatedAt, isError, refetch } = useInvoice(invoiceId);

  // Once the form is there it stays, also when a later read fails: it holds what was typed.
  if (invoice && dataUpdatedAt >= openedAt) return <PaymentForm invoice={invoice} {...form} />;
  return (
    <>
      <DialogHeader>
        <DialogTitle>Take a payment</DialogTitle>
        <DialogDescription>
          {isError ? 'Nothing was recorded.' : 'Reading the invoice.'}
        </DialogDescription>
      </DialogHeader>
      {isError ? (
        <DataError resource="this invoice" onRetry={() => void refetch()} />
      ) : (
        <div role="status" aria-label="Loading the invoice" className="space-y-4">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-36" />
        </div>
      )}
    </>
  );
}

/** The one place where money is taken: at the billing desk, at check-out and for an instalment. */
export function PaymentDialog({
  open,
  onOpenChange,
  invoiceId,
  start,
  onSaved,
}: PaymentDialogProps) {
  const [isBusy, setIsBusy] = useState(false);
  const [receiptFor, setReceiptFor] = useState<string | null>(null);

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !isBusy && onOpenChange(next)}>
        <DialogContent className="sm:max-w-xl">
          <PaymentContent
            key={invoiceId}
            invoiceId={invoiceId}
            start={start}
            onSaved={onSaved}
            onBusyChange={setIsBusy}
            onClose={() => onOpenChange(false)}
            onReceipt={() => {
              onOpenChange(false);
              setReceiptFor(invoiceId ?? null);
            }}
          />
        </DialogContent>
      </Dialog>
      <ReceiptDialog
        open={!!receiptFor}
        onOpenChange={(next) => !next && setReceiptFor(null)}
        invoiceId={receiptFor}
      />
    </>
  );
}
