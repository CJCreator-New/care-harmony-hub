import { useState } from 'react';
import { FileText, Printer } from 'lucide-react';
import { startOfToday, parseISO } from 'date-fns';

import {
  CardAmount,
  MONEY,
  MoneyHead,
  PatientCell,
  RowsSkeleton,
} from '@/components/billing/BillingTable';
import { PaymentDialog } from '@/components/billing/PaymentDialog';
import { ReceiptDialog } from '@/components/billing/ReceiptDialog';
import { DataError } from '@/components/common/DataStatus';
import { formatDay } from '@/components/patients/patientFormat';
import { SearchField } from '@/components/patients/SearchField';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  balanceOf,
  INVOICE_PAGE,
  useInvoices,
  type Invoice,
  type InvoiceFilter,
} from '@/hooks/useBilling';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { formatCurrency, formatNumber } from '@/lib/format';

const FILTERS: { value: InvoiceFilter; label: string }[] = [
  { value: 'open', label: 'To collect' },
  { value: 'paid', label: 'Paid' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
];

/** Worked out from the amounts, which decide what is owed. Colour marks what needs someone. */
export function invoiceStatus(invoice: Invoice): {
  label: string;
  variant: BadgeProps['variant'];
} {
  if (invoice.status === 'cancelled') return { label: 'Cancelled', variant: 'outline' };
  if (balanceOf(invoice) === 0) return { label: 'Paid', variant: 'secondary' };
  if (invoice.due_date && parseISO(invoice.due_date) < startOfToday())
    return { label: 'Overdue', variant: 'destructive' };
  return invoice.paid_amount > 0
    ? { label: 'Part paid', variant: 'warning' }
    : { label: 'Unpaid', variant: 'warning' };
}

interface InvoicesTabProps {
  /** Only the invoices of this patient. */
  patientId?: string;
  /** How many are open in the whole hospital. */
  openCount?: number;
  canTakePayment: boolean;
}

export function InvoicesTab({ patientId, openCount, canTakePayment }: InvoicesTabProps) {
  const [show, setShow] = useState<InvoiceFilter>('open');
  const [term, setTerm] = useState('');
  const search = useDebouncedValue(term.trim(), 250);
  const { data, isError, isPlaceholderData, refetch } = useInvoices({ show, search, patientId });
  const [payFor, setPayFor] = useState<string | null>(null);
  const [receiptFor, setReceiptFor] = useState<string | null>(null);

  const actions = (invoice: Invoice) => (
    <>
      <Button size="sm" variant="ghost" onClick={() => setReceiptFor(invoice.id)}>
        <Printer />
        Receipt<span className="sr-only"> for invoice {invoice.invoice_number}</span>
      </Button>
      {canTakePayment && balanceOf(invoice) > 0 && (
        <Button size="sm" variant="outline" onClick={() => setPayFor(invoice.id)}>
          Take payment<span className="sr-only"> for invoice {invoice.invoice_number}</span>
        </Button>
      )}
    </>
  );

  const renderEmpty = () => {
    if (search)
      return (
        <EmptyState
          icon={FileText}
          className="surface"
          title="No invoice matches"
          description={
            show === 'all'
              ? 'Check the invoice number, name or MRN.'
              : 'It may be under another status.'
          }
          action={
            <Button
              variant="outline"
              onClick={() => (show === 'all' ? setTerm('') : setShow('all'))}
            >
              {show === 'all' ? 'Clear the search' : 'Search all invoices'}
            </Button>
          }
        />
      );
    if (show === 'open')
      return (
        <EmptyState
          icon={FileText}
          className="surface"
          title={patientId ? 'This patient has no unpaid invoice' : 'Nothing to collect'}
          description="An invoice appears here as soon as it is created, until it is paid."
        />
      );
    return (
      <EmptyState
        icon={FileText}
        className="surface"
        title={`No ${show === 'all' ? '' : `${show} `}invoices`}
      />
    );
  };

  const renderList = () => {
    if (isError) return <DataError resource="invoices" onRetry={() => void refetch()} />;
    if (!data) return <RowsSkeleton label="Loading invoices" />;
    if (data.invoices.length === 0) return renderEmpty();
    const rows = data.invoices.map((invoice) => ({
      invoice,
      status: invoiceStatus(invoice),
      balance: balanceOf(invoice),
    }));
    return (
      <div aria-busy={isPlaceholderData} className="space-y-4">
        <TableCardList className="md:grid lg:hidden">
          {rows.map(({ invoice, status, balance }) => (
            <TableCard
              key={invoice.id}
              title={<PatientCell patient={invoice.patient} />}
              fields={[
                { label: 'Balance', value: <CardAmount>{formatCurrency(balance)}</CardAmount> },
                { label: 'Status', value: <Badge variant={status.variant}>{status.label}</Badge> },
                {
                  label: 'Total',
                  value: <span className="tabular-nums">{formatCurrency(invoice.total)}</span>,
                },
                {
                  label: 'Paid',
                  value: (
                    <span className="tabular-nums">{formatCurrency(invoice.paid_amount)}</span>
                  ),
                },
                {
                  label: 'Invoice',
                  value: <span className="identifier break-all">{invoice.invoice_number}</span>,
                },
                { label: 'Date', value: formatDay(invoice.created_at) },
              ]}
              actions={actions(invoice)}
            />
          ))}
        </TableCardList>
        <div className="surface hidden lg:block">
          <Table scrollLabel="Invoices">
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Patient</TableHead>
                <TableHead>Status</TableHead>
                <MoneyHead>Total</MoneyHead>
                <MoneyHead>Paid</MoneyHead>
                <MoneyHead>Balance</MoneyHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ invoice, status, balance }) => (
                <TableRow key={invoice.id}>
                  <TableCell className="whitespace-nowrap">
                    <span className="identifier block">{invoice.invoice_number}</span>
                    <span className="text-muted-foreground">{formatDay(invoice.created_at)}</span>
                  </TableCell>
                  <TableCell className="min-w-40">
                    <PatientCell patient={invoice.patient} />
                  </TableCell>
                  <TableCell>
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </TableCell>
                  <TableCell className={MONEY}>{formatCurrency(invoice.total)}</TableCell>
                  <TableCell className={MONEY}>{formatCurrency(invoice.paid_amount)}</TableCell>
                  <TableCell
                    className={`${MONEY} ${balance > 0 ? 'font-semibold' : 'text-muted-foreground'}`}
                  >
                    {formatCurrency(balance)}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">{actions(invoice)}</div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {data.total > INVOICE_PAGE && (
          <p className="text-sm text-muted-foreground">
            These are the latest {INVOICE_PAGE} of {formatNumber(data.total)}. Search to find an
            older one.
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField
          label="Search by invoice number, patient name or MRN"
          placeholder="Invoice number, name or MRN"
          className="min-w-0 flex-1 basis-72"
          value={term}
          onChange={setTerm}
        />
        <SegmentedControl
          label="Which invoices"
          value={show}
          onValueChange={setShow}
          options={FILTERS.map((filter) =>
            filter.value === 'open' && !patientId ? { ...filter, count: openCount } : filter
          )}
        />
      </div>
      {renderList()}
      {/* FUNC-33: refunds and waivers were authorised by a client-side PIN and written straight to
          invoices. They wait for the server-side adjust_invoice function (S1-01). */}
      <p className="text-sm text-muted-foreground">
        The app cannot record a refund or a waiver yet.
      </p>

      <PaymentDialog
        open={!!payFor}
        onOpenChange={(next) => !next && setPayFor(null)}
        invoiceId={payFor}
      />
      <ReceiptDialog
        open={!!receiptFor}
        onOpenChange={(next) => !next && setReceiptFor(null)}
        invoiceId={receiptFor}
      />
    </div>
  );
}
