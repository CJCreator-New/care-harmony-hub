import { useState, type ReactNode } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DataError } from '@/components/common/DataStatus';
import { SearchField } from '@/components/patients/SearchField';
import { formatDay } from '@/components/patients/patientFormat';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CalendarClock, FileText, Plus, Printer, RefreshCw, Shield } from 'lucide-react';
import {
  useInvoices,
  useInvoiceStats,
  useBillingRealtime,
  Invoice,
  Payment,
} from '@/hooks/useBilling';
import { useInsuranceClaims } from '@/hooks/useInsuranceClaims';
import { usePaymentPlans } from '@/hooks/usePaymentPlans';
import { CreateInvoiceModal } from '@/components/billing/CreateInvoiceModal';
import { CreateClaimModal } from '@/components/billing/CreateClaimModal';
import { EnhancedPaymentModal } from '@/components/billing/EnhancedPaymentModal';
import { ItemizedReceiptModal } from '@/components/billing/ItemizedReceiptModal';
import { CreatePaymentPlanModal } from '@/components/billing/CreatePaymentPlanModal';
import { RecordInstallmentModal } from '@/components/billing/RecordInstallmentModal';
import { evaluatePaymentPlanDelinquency } from '@/lib/clinical/billingCycleRules';
import { formatCurrency } from '@/lib/format';
import { usePermissions } from '@/hooks/usePermissions';

type StatusConfig = Record<string, { label: string; variant: BadgeProps['variant'] }>;

// Colour marks what still needs someone. Settled work stays neutral.
const STATUS_CONFIG: StatusConfig = {
  pending: { label: 'Unpaid', variant: 'warning' },
  partial: { label: 'Part paid', variant: 'warning' },
  paid: { label: 'Paid', variant: 'secondary' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
};

// `draft` and `under_review` are what the actions below look for. The table itself stores `pending`
// and `in_review` for the same two states, so both spellings need a label.
const CLAIM_STATUS_CONFIG: StatusConfig = {
  draft: { label: 'Not sent', variant: 'warning' },
  pending: { label: 'Not sent', variant: 'warning' },
  submitted: { label: 'Submitted', variant: 'secondary' },
  under_review: { label: 'Under review', variant: 'secondary' },
  in_review: { label: 'Under review', variant: 'secondary' },
  approved: { label: 'Approved', variant: 'success' },
  partially_approved: { label: 'Partly approved', variant: 'warning' },
  denied: { label: 'Denied', variant: 'destructive' },
  appealed: { label: 'Appealed', variant: 'secondary' },
  paid: { label: 'Paid', variant: 'secondary' },
};

const INVOICE_LIMIT = 100;

const isOutstanding = (invoice: Invoice) =>
  invoice.status === 'pending' || invoice.status === 'partial';

const claimNeedsAction = (claim: { status: string }) =>
  ['draft', 'pending', 'denied'].includes(claim.status);

/** Moves the rows that need someone to the top and keeps the order within each half. */
const needsActionFirst = <T,>(rows: T[], needsAction: (row: T) => boolean) => [
  ...rows.filter(needsAction),
  ...rows.filter((row) => !needsAction(row)),
];

interface PatientName {
  first_name: string;
  last_name: string;
  mrn: string;
}

const fullName = (patient?: PatientName) =>
  `${patient?.first_name ?? ''} ${patient?.last_name ?? ''}`.trim() || 'Unknown patient';

const PatientCell = ({ patient }: { patient?: PatientName }) => (
  <>
    <span className="block break-words font-medium">{fullName(patient)}</span>
    <span className="identifier block text-muted-foreground">{patient?.mrn}</span>
  </>
);

const RowsSkeleton = ({ label }: { label: string }) => (
  <div role="status" aria-label={label} className="surface divide-y">
    {Array.from({ length: 6 }, (_, index) => (
      <div key={index} className="flex items-center gap-6 px-4 py-4">
        <Skeleton className="h-4 flex-1" />
        <Skeleton className="hidden h-4 w-24 md:block" />
        <Skeleton className="h-4 w-20" />
      </div>
    ))}
  </div>
);

const MoneyHead = ({ children }: { children: ReactNode }) => (
  <TableHead className="text-right">{children}</TableHead>
);
const MONEY = 'whitespace-nowrap text-right tabular-nums';

/** The figure a card leads with. Wraps instead of being cut off. */
const CardAmount = ({ children }: { children: ReactNode }) => (
  <span className="break-words text-lg font-semibold tabular-nums">{children}</span>
);

export default function BillingPage() {
  useBillingRealtime();
  const permissions = usePermissions();
  const canTakePayment = permissions.can('billing:read');

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Modals state
  const [isCreateInvoiceModalOpen, setIsCreateInvoiceModalOpen] = useState(false);
  const [isCreateClaimModalOpen, setIsCreateClaimModalOpen] = useState(false);
  const [isCreatePlanModalOpen, setIsCreatePlanModalOpen] = useState(false);
  const [paymentModal, setPaymentModal] = useState<{ open: boolean; invoice: Invoice | null }>({
    open: false,
    invoice: null,
  });
  const [receiptModal, setReceiptModal] = useState<{
    open: boolean;
    invoice: Invoice | null;
    latestPayments?: Payment[];
  }>({
    open: false,
    invoice: null,
    latestPayments: undefined,
  });
  const [installmentModal, setInstallmentModal] = useState<{ open: boolean; plan: any | null }>({
    open: false,
    plan: null,
  });

  // `data` stays undefined until the first answer. A list says "none" only once it has one.
  const { data: invoices, isError: invoicesError, refetch: refetchInvoices } = useInvoices();
  const { data: stats, isError: statsError, refetch: refetchStats } = useInvoiceStats();
  const { claims, claimsError, refetchClaims, submitClaim, refreshClaimStatus } =
    useInsuranceClaims();
  const { paymentPlans, plansError, refetchPlans } = usePaymentPlans();

  const filteredInvoices = needsActionFirst(
    (invoices ?? []).filter((inv) => {
      const matchesSearch =
        inv.invoice_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
        inv.patient?.first_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        inv.patient?.last_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        inv.patient?.mrn.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus = statusFilter === 'all' || inv.status === statusFilter;

      return matchesSearch && matchesStatus;
    }),
    isOutstanding
  );

  const handlePaymentSuccess = (updatedInvoice: Invoice, recordedPayments: Payment[]) => {
    // Automatically open itemized receipt upon successful payment completion
    setReceiptModal({
      open: true,
      invoice: updatedInvoice,
      latestPayments: recordedPayments,
    });
  };

  // Nothing is said until the totals have loaded: a placeholder ₹0.00 reads as "all paid".
  const openCount = stats ? stats.pending + stats.partial : 0;
  const summary =
    stats && !statsError
      ? `${formatCurrency(stats.totalOutstanding)} outstanding, ${openCount} ${openCount === 1 ? 'invoice' : 'invoices'} not fully paid`
      : undefined;
  const statusCount = (count: number | undefined) => (statsError ? undefined : count);

  const invoiceActions = (invoice: Invoice) => (
    <>
      <Button size="sm" variant="ghost" onClick={() => setReceiptModal({ open: true, invoice })}>
        <Printer />
        Receipt
        <span className="sr-only"> for invoice {invoice.invoice_number}</span>
      </Button>
      {invoice.status !== 'paid' && invoice.status !== 'cancelled' && canTakePayment && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setPaymentModal({ open: true, invoice })}
        >
          Take payment
          <span className="sr-only"> for invoice {invoice.invoice_number}</span>
        </Button>
      )}
    </>
  );

  const renderInvoices = () => {
    if (invoicesError)
      return <DataError resource="invoices" onRetry={() => void refetchInvoices()} />;
    if (!invoices) return <RowsSkeleton label="Loading invoices" />;
    if (filteredInvoices.length === 0)
      return invoices.length > 0 ? (
        <EmptyState
          icon={FileText}
          className="surface"
          title="No invoice matches"
          description="Check the invoice number or name, or clear the filters."
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('all');
              }}
            >
              Clear search and filters
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={FileText}
          className="surface"
          title="No invoices yet"
          description="Invoices appear here once they are created."
        />
      );
    const rows = filteredInvoices.map((invoice) => ({
      invoice,
      status: STATUS_CONFIG[invoice.status] || STATUS_CONFIG.pending,
      balance: Math.max(0, invoice.total - invoice.paid_amount),
    }));
    return (
      <>
        <TableCardList className="md:grid lg:hidden">
          {rows.map(({ invoice, status, balance }) => (
            <TableCard
              key={invoice.id}
              title={<PatientCell patient={invoice.patient} />}
              fields={[
                { label: 'Balance', value: <CardAmount>{formatCurrency(balance)}</CardAmount> },
                {
                  label: 'Status',
                  value: <Badge variant={status.variant}>{status.label}</Badge>,
                },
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
              actions={invoiceActions(invoice)}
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
                    <div className="flex justify-end gap-1">{invoiceActions(invoice)}</div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        {invoices.length === INVOICE_LIMIT && (
          <p className="text-sm text-muted-foreground">
            This list holds the latest {INVOICE_LIMIT} invoices. Older ones are not shown.
          </p>
        )}
        {/* FUNC-33: adjustments/refunds were authorised by a hardcoded client-side PIN and written
            straight to invoices. Disabled until the server-side adjust_invoice RPC lands (S1-01).
            Said once here instead of as a disabled button in every row. */}
        <p className="text-sm text-muted-foreground">
          Waivers, concessions and refunds are temporarily disabled pending server-side approval.
          Contact an administrator.
        </p>
      </>
    );
  };

  type Claim = NonNullable<typeof claims>[number];

  const claimActions = (claim: Claim) => (
    <>
      {claim.status === 'draft' && (
        <Button
          size="sm"
          variant="outline"
          loading={submitClaim.isPending && submitClaim.variables === claim.id}
          disabled={submitClaim.isPending}
          onClick={() => submitClaim.mutate(claim.id)}
        >
          Submit claim
          <span className="sr-only"> {claim.claim_number}</span>
        </Button>
      )}
      {['submitted', 'under_review'].includes(claim.status) && (
        <Button
          size="sm"
          variant="ghost"
          loading={refreshClaimStatus.isPending && refreshClaimStatus.variables === claim.id}
          disabled={refreshClaimStatus.isPending}
          onClick={() => refreshClaimStatus.mutate(claim.id)}
        >
          <RefreshCw />
          Refresh status
          <span className="sr-only"> of claim {claim.claim_number}</span>
        </Button>
      )}
    </>
  );

  const claimStatus = (claim: Claim) => {
    const status = CLAIM_STATUS_CONFIG[claim.status] ?? {
      label: claim.status.replace(/_/g, ' '),
      variant: 'outline' as const,
    };
    return (
      <>
        <Badge variant={status.variant}>{status.label}</Badge>
        {claim.denial_reason && (
          <span className="mt-1 block max-w-64 break-words text-destructive">
            Reason: {claim.denial_reason}
          </span>
        )}
      </>
    );
  };

  const approvedAmount = (claim: Claim) =>
    claim.approved_amount != null ? formatCurrency(claim.approved_amount) : '—';

  const renderClaims = () => {
    if (claimsError)
      return <DataError resource="insurance claims" onRetry={() => void refetchClaims()} />;
    if (!claims) return <RowsSkeleton label="Loading insurance claims" />;
    if (claims.length === 0)
      return (
        <EmptyState
          icon={Shield}
          className="surface"
          title="No insurance claims yet"
          description="Create a claim to bill a patient's insurer."
        />
      );
    const rows = needsActionFirst(claims, claimNeedsAction);
    return (
      <>
        <TableCardList className="md:grid lg:hidden">
          {rows.map((claim) => (
            <TableCard
              key={claim.id}
              title={<PatientCell patient={claim.patient} />}
              fields={[
                {
                  label: 'Claim value',
                  value: <CardAmount>{formatCurrency(claim.claim_amount)}</CardAmount>,
                },
                { label: 'Status', value: claimStatus(claim) },
                { label: 'Insurer', value: claim.insurance_provider },
                {
                  label: 'Approved',
                  value: <span className="tabular-nums">{approvedAmount(claim)}</span>,
                },
                {
                  label: 'Claim',
                  value: <span className="identifier break-all">{claim.claim_number}</span>,
                },
                {
                  label: 'Diagnosis (ICD-10)',
                  value: <span className="identifier">{claim.diagnosis_codes?.[0] ?? '—'}</span>,
                },
              ]}
              actions={claimActions(claim)}
            />
          ))}
        </TableCardList>
        <div className="surface hidden lg:block">
          <Table scrollLabel="Insurance claims">
            <TableHeader>
              <TableRow>
                <TableHead>Claim</TableHead>
                <TableHead>Patient</TableHead>
                <TableHead>Diagnosis (ICD-10)</TableHead>
                <TableHead>Status</TableHead>
                <MoneyHead>Claim value</MoneyHead>
                <MoneyHead>Approved</MoneyHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((claim) => (
                <TableRow key={claim.id}>
                  <TableCell>
                    <span className="identifier block whitespace-nowrap">{claim.claim_number}</span>
                    <span className="break-words text-muted-foreground">
                      {claim.insurance_provider}
                    </span>
                  </TableCell>
                  <TableCell className="min-w-40">
                    <PatientCell patient={claim.patient} />
                  </TableCell>
                  <TableCell className="identifier">{claim.diagnosis_codes?.[0] ?? '—'}</TableCell>
                  <TableCell>{claimStatus(claim)}</TableCell>
                  <TableCell className={`${MONEY} font-semibold`}>
                    {formatCurrency(claim.claim_amount)}
                  </TableCell>
                  <TableCell className={MONEY}>{approvedAmount(claim)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end">{claimActions(claim)}</div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </>
    );
  };

  type Plan = NonNullable<typeof paymentPlans>[number];

  const planAction = (plan: Plan) =>
    plan.status !== 'completed' &&
    plan.remaining_balance > 0 && (
      <Button size="sm" variant="outline" onClick={() => setInstallmentModal({ open: true, plan })}>
        Collect installment
        <span className="sr-only"> from {fullName(plan.patient)}</span>
      </Button>
    );

  const renderPlans = () => {
    if (plansError)
      return <DataError resource="payment plans" onRetry={() => void refetchPlans()} />;
    if (!paymentPlans) return <RowsSkeleton label="Loading payment plans" />;
    if (paymentPlans.length === 0)
      return (
        <EmptyState
          icon={CalendarClock}
          className="surface"
          title="No payment plans yet"
          description="Set one up when a patient needs to pay an invoice over time."
        />
      );
    const rows = needsActionFirst(
      paymentPlans.map((plan) => ({ plan, delinquency: evaluatePaymentPlanDelinquency(plan) })),
      ({ delinquency }) => delinquency.isDelinquent
    );
    const progress = (plan: Plan) => `${plan.paid_installments ?? 0} of ${plan.total_installments}`;
    const schedule = (plan: Plan) =>
      `${formatCurrency(plan.installment_amount)} ${plan.installment_frequency.replace('_', ' ')}`;
    return (
      <>
        <TableCardList className="md:grid lg:hidden">
          {rows.map(({ plan, delinquency }) => (
            <TableCard
              key={plan.id}
              title={<PatientCell patient={plan.patient} />}
              fields={[
                {
                  label: 'Remaining',
                  value: <CardAmount>{formatCurrency(plan.remaining_balance)}</CardAmount>,
                },
                {
                  label: 'Status',
                  value: <Badge variant={delinquency.badgeVariant}>{delinquency.label}</Badge>,
                },
                {
                  label: 'Total',
                  value: <span className="tabular-nums">{formatCurrency(plan.total_amount)}</span>,
                },
                { label: 'Next due', value: formatDay(plan.next_due_date) || '—' },
                {
                  label: 'Installment',
                  value: <span className="tabular-nums">{schedule(plan)}</span>,
                },
                { label: 'Installments paid', value: progress(plan) },
              ]}
              actions={planAction(plan)}
            />
          ))}
        </TableCardList>
        <div className="surface hidden lg:block">
          <Table scrollLabel="Payment plans">
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Next due</TableHead>
                <TableHead>Installments paid</TableHead>
                <MoneyHead>Installment</MoneyHead>
                <MoneyHead>Total</MoneyHead>
                <MoneyHead>Remaining</MoneyHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ plan, delinquency }) => (
                <TableRow key={plan.id}>
                  <TableCell className="min-w-40">
                    <PatientCell patient={plan.patient} />
                  </TableCell>
                  <TableCell>
                    <Badge variant={delinquency.badgeVariant}>{delinquency.label}</Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatDay(plan.next_due_date) || '—'}
                  </TableCell>
                  <TableCell className="tabular-nums">{progress(plan)}</TableCell>
                  <TableCell className={MONEY}>{schedule(plan)}</TableCell>
                  <TableCell className={MONEY}>{formatCurrency(plan.total_amount)}</TableCell>
                  <TableCell className={`${MONEY} font-semibold`}>
                    {formatCurrency(plan.remaining_balance)}
                  </TableCell>
                  <TableCell className="text-right">{planAction(plan)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Billing"
          description={summary}
          actions={
            <Button onClick={() => setIsCreateInvoiceModalOpen(true)} disabled={!canTakePayment}>
              <Plus />
              New invoice
            </Button>
          }
        />
        {statsError && (
          <DataError resource="the billing totals" onRetry={() => void refetchStats()} />
        )}

        <Tabs defaultValue="invoices" className="space-y-4">
          <TabsList>
            <TabsTrigger value="invoices">Invoices</TabsTrigger>
            <TabsTrigger value="claims">Insurance claims</TabsTrigger>
            <TabsTrigger value="plans">Payment plans</TabsTrigger>
          </TabsList>

          <TabsContent value="invoices" className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <SearchField
                label="Search by invoice number, patient name or MRN"
                placeholder="Search invoice number, name or MRN"
                className="min-w-0 flex-1 basis-72"
                value={searchTerm}
                onChange={setSearchTerm}
              />
              <SegmentedControl
                label="Invoice status"
                value={statusFilter}
                onValueChange={setStatusFilter}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'pending', label: 'Unpaid', count: statusCount(stats?.pending) },
                  { value: 'partial', label: 'Part paid', count: statusCount(stats?.partial) },
                  { value: 'paid', label: 'Paid', count: statusCount(stats?.paid) },
                  { value: 'cancelled', label: 'Cancelled' },
                ]}
              />
            </div>
            {renderInvoices()}
          </TabsContent>

          <TabsContent value="claims" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Claims that are not sent or were denied come first.
              </p>
              <Button variant="outline" onClick={() => setIsCreateClaimModalOpen(true)}>
                <Plus />
                Create claim
              </Button>
            </div>
            {renderClaims()}
          </TabsContent>

          <TabsContent value="plans" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Overdue plans come first. A plan defaults after a 14-day grace period.
              </p>
              <Button variant="outline" onClick={() => setIsCreatePlanModalOpen(true)}>
                <Plus />
                New payment plan
              </Button>
            </div>
            {renderPlans()}
          </TabsContent>
        </Tabs>
      </div>

      <CreateInvoiceModal
        open={isCreateInvoiceModalOpen}
        onOpenChange={setIsCreateInvoiceModalOpen}
      />

      <CreateClaimModal open={isCreateClaimModalOpen} onOpenChange={setIsCreateClaimModalOpen} />

      <CreatePaymentPlanModal
        open={isCreatePlanModalOpen}
        onOpenChange={setIsCreatePlanModalOpen}
      />

      <EnhancedPaymentModal
        open={paymentModal.open}
        onOpenChange={(open) => setPaymentModal({ open, invoice: paymentModal.invoice })}
        invoice={paymentModal.invoice}
        onPaymentSuccess={handlePaymentSuccess}
      />

      <ItemizedReceiptModal
        open={receiptModal.open}
        onOpenChange={(open) => setReceiptModal({ open, invoice: receiptModal.invoice })}
        invoice={receiptModal.invoice}
        latestPayments={receiptModal.latestPayments}
      />

      <RecordInstallmentModal
        open={installmentModal.open}
        onOpenChange={(open) => setInstallmentModal({ open, plan: installmentModal.plan })}
        plan={installmentModal.plan}
      />
    </DashboardLayout>
  );
}
