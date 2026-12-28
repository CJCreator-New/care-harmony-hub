import { useEffect, useRef, useState } from 'react';
import { Info, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import { ChosenPatient, type BillPatient } from '@/components/billing/ChosenPatient';
import { MoneyLines } from '@/components/billing/MoneySummary';
import { PaymentDialog } from '@/components/billing/PaymentDialog';
import { DataError } from '@/components/common/DataStatus';
import { formatDay } from '@/components/patients/patientFormat';
import { PatientSearch } from '@/components/patients/PatientSearch';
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
import { Skeleton } from '@/components/ui/skeleton';
import { useCreateInvoice } from '@/hooks/useBilling';
import { useUnbilledCharges, type UnbilledCharge } from '@/hooks/useUnbilledCharges';
import { billTotals, lineTotal } from '@/lib/clinical/billingMath';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

/** One item of the invoice. Numbers stay text while someone types them. */
interface Row {
  key: string;
  charge?: UnbilledCharge;
  description: string;
  quantity: string;
  price: string;
  gst: string;
}

const textOf = (value: number | null) => (value === null ? '' : String(value));

const rowFrom = (charge?: UnbilledCharge): Row => ({
  key: charge?.id ?? crypto.randomUUID(),
  charge,
  description: charge?.description ?? '',
  quantity: charge ? textOf(charge.quantity) : '1',
  price: textOf(charge?.unitPrice ?? null),
  gst: '0',
});

const lineOf = (row: Row) => ({
  quantity: Number(row.quantity) || 0,
  unit_price: Number(row.price) || 0,
  tax_percent: Number(row.gst) || 0,
});

type Field = 'description' | 'quantity' | 'price' | 'gst';

/** The first thing that is wrong with an item. A price of 0 is allowed, an empty price is not. */
function problemOf(row: Row): { field: Field; message: string } | undefined {
  const quantity = Number(row.quantity);
  const gst = Number(row.gst);
  if (!row.description.trim())
    return { field: 'description', message: 'Write what this is for, or remove the item.' };
  if (!row.quantity.trim() || !Number.isInteger(quantity) || quantity < 1)
    return { field: 'quantity', message: 'Enter how many.' };
  if (!row.price.trim() || !(Number(row.price) >= 0))
    return { field: 'price', message: 'Enter the price. Type 0 if it is free.' };
  if (!(gst >= 0 && gst <= 100)) return { field: 'gst', message: 'Enter a rate from 0 to 100.' };
  return undefined;
}

const NUMBER_FIELDS: { field: Exclude<Field, 'description'>; label: string; step: string }[] = [
  { field: 'quantity', label: 'Quantity', step: '1' },
  { field: 'price', label: 'Unit price (₹)', step: '0.01' },
  { field: 'gst', label: 'GST (%)', step: '0.1' },
];

interface InvoiceFormProps {
  patient: BillPatient;
  /** Left out when the patient was chosen before this dialog opened. */
  onChangePatient?: () => void;
  createInvoice: ReturnType<typeof useCreateInvoice>;
  onCancel: () => void;
  onCreated: (invoice: { id: string; total: number }) => void;
}

function InvoiceForm({
  patient,
  onChangePatient,
  createInvoice,
  onCancel,
  onCreated,
}: InvoiceFormProps) {
  const { data, isError, isFetchedAfterMount, refetch } = useUnbilledCharges(patient.id);
  const isLoading = !isError && !isFetchedAfterMount;
  const [rows, setRows] = useState<Row[]>([]);
  const [discount, setDiscount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [tried, setTried] = useState(false);

  // Finished work goes on the invoice at once. What is unsure waits below for a decision.
  const wasFilled = useRef(new Set<string>());
  useEffect(() => {
    if (isLoading || !data) return;
    const added = data.charges.filter(
      (charge) => charge.isDone && !charge.maybeOn && !wasFilled.current.has(charge.id)
    );
    added.forEach((charge) => wasFilled.current.add(charge.id));
    if (added.length > 0)
      setRows((current) => [
        ...current,
        ...added
          .filter((charge) => !current.some((row) => row.key === charge.id))
          .map((charge) => rowFrom(charge)),
      ]);
  }, [isLoading, data]);

  const edit = (key: string, next: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...next } : row)));
  const others = (data?.charges ?? []).filter(
    (charge) => !rows.some((row) => row.key === charge.id)
  );

  const discountPercent = Number(discount) || 0;
  const badDiscount = discountPercent < 0 || discountPercent > 100;
  const totals = billTotals(rows.map(lineOf), discountPercent);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (rows.length === 0) return;
    const wrong = rows.find(problemOf);
    if (wrong) {
      document.getElementById(`${wrong.key}-${problemOf(wrong)!.field}`)?.focus();
      return;
    }
    if (badDiscount) {
      document.getElementById('invoice-discount')?.focus();
      return;
    }
    createInvoice.mutate(
      {
        patientId: patient.id,
        items: rows.map((row) => ({
          ...lineOf(row),
          description: row.description.trim(),
          item_type: row.charge?.source ?? 'service',
          sourceId: row.charge?.id,
        })),
        discountPercent,
        dueDate: dueDate || undefined,
        notes: notes.trim() || undefined,
      },
      { onSuccess: onCreated }
    );
  };

  const isPending = createInvoice.isPending;

  return (
    <form onSubmit={submit} noValidate className="grid min-w-0 gap-6">
      <ChosenPatient patient={patient} onChange={onChangePatient} disabled={isPending} />

      <section aria-labelledby="invoice-items" className="space-y-3">
        <h3 id="invoice-items" className="text-sm font-medium">
          Items
        </h3>
        {isError && (
          <DataError
            resource="what is not billed yet. You can still add items by hand"
            onRetry={() => void refetch()}
          />
        )}
        {!isError && !!data?.failed.length && (
          <DataError
            resource={`the ${data.failed.join(' and ')} of this patient, so the list may be short`}
            onRetry={() => void refetch()}
          />
        )}
        {data?.isHidden && (
          <Alert variant="info" role="note">
            <Info />
            <AlertTitle>The app cannot fill in the items for you</AlertTitle>
            <AlertDescription>
              The front desk may not read tests, medicines and consultations. Ask the doctor, the
              lab or the pharmacy what to bill, and add each item by hand.
            </AlertDescription>
          </Alert>
        )}
        {isLoading ? (
          <div role="status" aria-label="Looking for work that is not billed" className="space-y-2">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        ) : rows.length === 0 ? (
          <p
            className={cn('text-sm', tried ? 'text-destructive' : 'text-muted-foreground')}
            role={tried ? 'alert' : undefined}
          >
            {tried
              ? 'Add at least one item.'
              : isError || data?.isHidden || others.length > 0
                ? 'Nothing is on this invoice yet.'
                : 'No work without a bill was found in the last 90 days. Add an item by hand.'}
          </p>
        ) : (
          <ol className="divide-y border-y">
            {rows.map((row, index) => {
              const problem = tried ? problemOf(row) : undefined;
              const nth = <span className="sr-only"> of item {index + 1}</span>;
              const inputProps = (field: Field) => ({
                id: `${row.key}-${field}`,
                value: row[field],
                disabled: isPending,
                'aria-invalid': problem?.field === field,
                'aria-describedby': problem?.field === field ? `${row.key}-error` : undefined,
                onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
                  edit(row.key, { [field]: event.target.value }),
              });
              return (
                <li key={row.key} className="space-y-3 py-4">
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1 space-y-2">
                      <Label htmlFor={`${row.key}-description`}>Description{nth}</Label>
                      <Input autoComplete="off" aria-required {...inputProps('description')} />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={isPending}
                      onClick={() => setRows(rows.filter(({ key }) => key !== row.key))}
                      aria-label={`Remove item ${index + 1}`}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[6rem_9rem_6rem_minmax(0,1fr)]">
                    {NUMBER_FIELDS.map(({ field, label, step }) => (
                      <div key={field} className="min-w-0 space-y-2">
                        <Label htmlFor={`${row.key}-${field}`}>
                          {label}
                          {nth}
                        </Label>
                        <Input
                          type="number"
                          inputMode={field === 'quantity' ? 'numeric' : 'decimal'}
                          min="0"
                          step={step}
                          className="tabular-nums"
                          {...inputProps(field)}
                        />
                      </div>
                    ))}
                    <p className="flex min-h-9 items-center justify-end text-sm font-medium tabular-nums">
                      <span className="sr-only">Line total </span>
                      {formatCurrency(lineTotal(lineOf(row)))}
                    </p>
                  </div>
                  {problem && (
                    <p id={`${row.key}-error`} className="text-sm text-destructive">
                      {problem.message}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={() => setRows([...rows, rowFrom()])}
        >
          <Plus />
          {rows.length > 0 ? 'Add another item' : 'Add an item'}
        </Button>
      </section>

      {others.length > 0 && !isLoading && (
        <section aria-labelledby="invoice-others" className="space-y-2">
          <h3 id="invoice-others" className="text-sm font-medium">
            Not on this invoice
          </h3>
          <ul className="divide-y rounded-xl border text-sm">
            {others.map((charge) => (
              <li key={charge.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block break-words font-medium">{charge.description}</span>
                  <span className="text-muted-foreground">
                    {formatDay(charge.date)}
                    {!charge.isDone && ', not done yet'}
                    {charge.maybeOn && (
                      <>
                        , may already be on{' '}
                        <span className="identifier break-all">{charge.maybeOn}</span>
                      </>
                    )}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => setRows([...rows, rowFrom(charge)])}
                >
                  Add<span className="sr-only"> {charge.description}</span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="invoice-discount">Discount (%), optional</Label>
          <Input
            id="invoice-discount"
            type="number"
            inputMode="decimal"
            min="0"
            max="100"
            step="0.5"
            className="tabular-nums"
            disabled={isPending}
            aria-invalid={badDiscount}
            aria-describedby={badDiscount ? 'invoice-discount-error' : undefined}
            value={discount}
            onChange={(event) => setDiscount(event.target.value)}
          />
          {badDiscount && (
            <p id="invoice-discount-error" className="text-sm text-destructive">
              Enter a discount from 0 to 100.
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="invoice-due">Pay before, optional</Label>
          <Input
            id="invoice-due"
            type="date"
            disabled={isPending}
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="invoice-notes">Notes, optional</Label>
          <Input
            id="invoice-notes"
            autoComplete="off"
            disabled={isPending}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
      </div>

      <div aria-live="polite" className="rounded-xl bg-muted px-4 py-3">
        <MoneyLines
          lines={[
            { label: 'Subtotal', value: totals.subtotal },
            ...(totals.discount > 0
              ? [{ label: `Discount (${discountPercent}%)`, value: -totals.discount }]
              : []),
            ...(totals.tax > 0 ? [{ label: 'GST', value: totals.tax }] : []),
            { label: 'Total', value: totals.total, isTotal: true },
          ]}
        />
      </div>

      {createInvoice.isError && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Invoice not created</AlertTitle>
          <AlertDescription>{createInvoice.error.message}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" disabled={isPending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={isPending} disabled={isLoading}>
          Create invoice
        </Button>
      </DialogFooter>
    </form>
  );
}

interface NewInvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The patient of the row or page this was opened from. */
  patient?: BillPatient | null;
}

/** Makes an invoice from the work that is not billed yet, then goes on to its payment. */
export function NewInvoiceDialog({ open, onOpenChange, patient }: NewInvoiceDialogProps) {
  // Kept here, not in the form: it remembers an invoice that still has to be taken back.
  const createInvoice = useCreateInvoice();
  const [chosen, setChosen] = useState<BillPatient | null>(null);
  const [term, setTerm] = useState('');
  const [payFor, setPayFor] = useState<string | null>(null);
  const current = patient ?? chosen;

  const close = () => {
    onOpenChange(false);
    setChosen(null);
    setTerm('');
    createInvoice.reset();
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !createInvoice.isPending) close();
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>New invoice</DialogTitle>
            <DialogDescription>
              {current
                ? 'Check the items and enter the missing prices. The payment comes next.'
                : 'Find the patient first.'}
            </DialogDescription>
          </DialogHeader>
          {current ? (
            <InvoiceForm
              key={current.id}
              patient={current}
              onChangePatient={patient ? undefined : () => setChosen(null)}
              createInvoice={createInvoice}
              onCancel={close}
              onCreated={(invoice) => {
                close();
                if (invoice.total > 0) setPayFor(invoice.id);
                else toast.success('Invoice created. There is nothing to pay on it.');
              }}
            />
          ) : (
            <PatientSearch term={term} onTermChange={setTerm} onChoose={setChosen} />
          )}
        </DialogContent>
      </Dialog>
      <PaymentDialog
        open={!!payFor}
        onOpenChange={(next) => !next && setPayFor(null)}
        invoiceId={payFor}
      />
    </>
  );
}
