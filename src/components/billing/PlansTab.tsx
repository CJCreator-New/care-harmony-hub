import { useState } from 'react';
import { CalendarClock, Plus, TriangleAlert } from 'lucide-react';
import { format } from 'date-fns';

import {
  CardAmount,
  MONEY,
  MoneyHead,
  needsActionFirst,
  PatientCell,
  RowsSkeleton,
} from '@/components/billing/BillingTable';
import { ChooseInvoice } from '@/components/billing/ChooseInvoice';
import { MoneyLines } from '@/components/billing/MoneySummary';
import { PaymentDialog } from '@/components/billing/PaymentDialog';
import { DataError } from '@/components/common/DataStatus';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { balanceOf, type Invoice } from '@/hooks/useBilling';
import {
  dueDateOf,
  FREQUENCIES,
  instalmentOf,
  planProgress,
  useCreatePaymentPlan,
  usePaymentPlans,
  type Frequency,
  type PaymentPlan,
} from '@/hooks/usePaymentPlans';
import { formatCurrency } from '@/lib/format';

type Progress = ReturnType<typeof planProgress>;

function planStatus(
  plan: PaymentPlan,
  progress: Progress
): {
  label: string;
  variant: BadgeProps['variant'];
} {
  if (plan.status === 'cancelled') return { label: 'Cancelled', variant: 'outline' };
  if (progress.isOver) return { label: 'Paid', variant: 'secondary' };
  if (!plan.invoice) return { label: 'No invoice', variant: 'warning' };
  if (progress.daysOverdue > 0)
    return {
      label: `${progress.daysOverdue} ${progress.daysOverdue === 1 ? 'day' : 'days'} overdue`,
      variant: 'destructive',
    };
  return { label: 'On time', variant: 'secondary' };
}

/** Money that an older version wrote on the plan only. Nobody finds it in the accounts. */
const PlanWarning = ({ plan, progress }: { plan: PaymentPlan; progress: Progress }) => {
  const lines = [
    !plan.invoice &&
      !progress.isOver &&
      'This plan has no invoice, so nothing can be collected on it. Create an invoice and a new plan.',
    progress.notOnInvoice > 0 &&
      `${formatCurrency(progress.notOnInvoice)} was written on this plan but is not in the payments. Compare it with the receipts.`,
  ].filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <span className="mt-1 flex max-w-72 items-start gap-1.5 whitespace-normal text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
      <span>{lines.join(' ')}</span>
    </span>
  );
};

export function PlansTab({ canTakePayment }: { canTakePayment: boolean }) {
  const { data: plans, isError, refetch } = usePaymentPlans();
  const [isCreating, setIsCreating] = useState(false);
  const [collecting, setCollecting] = useState<PaymentPlan | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);

  const renderList = () => {
    if (isError) return <DataError resource="payment plans" onRetry={() => void refetch()} />;
    if (!plans) return <RowsSkeleton label="Loading payment plans" />;
    if (plans.length === 0)
      return (
        <EmptyState
          icon={CalendarClock}
          className="surface"
          title="No payment plans yet"
          description="Set one up when a patient needs to pay an invoice over time."
        />
      );
    const rows = needsActionFirst(
      needsActionFirst(
        plans.map((plan) => ({ plan, progress: planProgress(plan) })),
        ({ progress }) => !progress.isOver
      ),
      ({ progress }) => progress.daysOverdue > 0
    ).map(({ plan, progress }) => {
      const status = planStatus(plan, progress);
      const frequency = FREQUENCIES.find(({ value }) => value === plan.installment_frequency);
      return {
        plan,
        status: (
          <>
            <Badge variant={status.variant}>{status.label}</Badge>
            <PlanWarning plan={plan} progress={progress} />
          </>
        ),
        remaining: formatCurrency(progress.remaining),
        nextDue: progress.nextDue ? format(progress.nextDue, 'd MMM yyyy') : '—',
        paid:
          progress.paidInstalments === null
            ? '—'
            : `${progress.paidInstalments} of ${plan.total_installments}`,
        instalment: `${formatCurrency(plan.installment_amount)} ${(frequency?.label ?? '').toLowerCase()}`,
        action: canTakePayment && plan.invoice && !progress.isOver && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setCollecting(plan);
              setIsPaymentOpen(true);
            }}
          >
            Collect instalment
            <span className="sr-only"> on invoice {plan.invoice.invoice_number}</span>
          </Button>
        ),
      };
    });
    return (
      <>
        <TableCardList className="md:grid lg:hidden">
          {rows.map(({ plan, ...row }) => (
            <TableCard
              key={plan.id}
              title={<PatientCell patient={plan.patient} />}
              fields={[
                { label: 'Still to pay', value: <CardAmount>{row.remaining}</CardAmount> },
                { label: 'Status', value: row.status },
                { label: 'Next due', value: row.nextDue },
                { label: 'Instalments paid', value: row.paid },
                {
                  label: 'Instalment',
                  value: <span className="tabular-nums">{row.instalment}</span>,
                },
                {
                  label: 'Invoice',
                  value: (
                    <span className="identifier break-all">
                      {plan.invoice?.invoice_number ?? '—'}
                    </span>
                  ),
                },
              ]}
              actions={row.action}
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
                <TableHead>Instalments paid</TableHead>
                <MoneyHead>Instalment</MoneyHead>
                <MoneyHead>Still to pay</MoneyHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ plan, ...row }) => (
                <TableRow key={plan.id}>
                  <TableCell className="min-w-40">
                    <PatientCell patient={plan.patient} />
                  </TableCell>
                  <TableCell>{row.status}</TableCell>
                  <TableCell className="whitespace-nowrap">{row.nextDue}</TableCell>
                  <TableCell className="tabular-nums">{row.paid}</TableCell>
                  <TableCell className={MONEY}>{row.instalment}</TableCell>
                  <TableCell className={`${MONEY} font-semibold`}>{row.remaining}</TableCell>
                  <TableCell className="text-right">{row.action}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Overdue plans come first. Every payment on the invoice counts.
        </p>
        {canTakePayment && (
          <Button variant="outline" onClick={() => setIsCreating(true)}>
            <Plus />
            New payment plan
          </Button>
        )}
      </div>
      {renderList()}
      <Dialog open={isCreating} onOpenChange={setIsCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New payment plan</DialogTitle>
            <DialogDescription>
              Splits what is still due on one invoice. If they pay something today, take that
              payment first.
            </DialogDescription>
          </DialogHeader>
          <ChooseInvoice onCancel={() => setIsCreating(false)}>
            {(invoice, patient) => (
              <PlanForm
                key={invoice.id}
                invoice={invoice}
                patientId={patient.id}
                onClose={() => setIsCreating(false)}
              />
            )}
          </ChooseInvoice>
        </DialogContent>
      </Dialog>
      <PaymentDialog
        open={isPaymentOpen}
        onOpenChange={setIsPaymentOpen}
        invoiceId={collecting?.invoice_id}
        start={{ amount: collecting?.installment_amount }}
      />
    </div>
  );
}

function PlanForm({
  invoice,
  patientId,
  onClose,
}: {
  invoice: Invoice;
  patientId: string;
  onClose: () => void;
}) {
  const create = useCreatePaymentPlan();
  const [frequency, setFrequency] = useState<Frequency>('monthly');
  const [count, setCount] = useState('3');
  const [notes, setNotes] = useState('');
  const [tried, setTried] = useState(false);
  const instalments = Number(count);
  const isValid = Number.isInteger(instalments) && instalments >= 2 && instalments <= 60;
  const balance = balanceOf(invoice);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!isValid) return;
    create.mutate(
      { patientId, invoice, frequency, count: instalments, notes: notes.trim() || undefined },
      { onSuccess: onClose }
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid min-w-0 gap-5">
      <div className="space-y-2">
        <p className="text-sm font-medium" aria-hidden="true">
          How often
        </p>
        <SegmentedControl
          label="How often"
          className="flex-wrap"
          value={frequency}
          onValueChange={setFrequency}
          options={FREQUENCIES}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="plan-count">Number of instalments</Label>
        <Input
          id="plan-count"
          type="number"
          inputMode="numeric"
          min="2"
          max="60"
          className="max-w-32 tabular-nums"
          aria-invalid={tried && !isValid}
          aria-describedby={tried && !isValid ? 'plan-count-error' : undefined}
          value={count}
          onChange={(event) => setCount(event.target.value)}
        />
        {tried && !isValid && (
          <p id="plan-count-error" className="text-sm text-destructive">
            Enter a whole number from 2 to 60.
          </p>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="plan-notes">Notes, optional</Label>
        <Input
          id="plan-notes"
          autoComplete="off"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>
      {isValid && (
        <div aria-live="polite" className="rounded-xl bg-muted px-4 py-3">
          <MoneyLines
            lines={[
              { label: 'Still to pay', value: balance },
              {
                label: 'First instalment due',
                value: format(dueDateOf(new Date(), frequency, 1), 'd MMM yyyy'),
              },
              {
                label: `Each of the ${instalments} instalments`,
                value: instalmentOf(balance, instalments),
                isTotal: true,
              },
            ]}
          />
        </div>
      )}
      {create.isError && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Payment plan not saved</AlertTitle>
          <AlertDescription>{create.error.message}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={create.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending}>
          Create payment plan
        </Button>
      </DialogFooter>
    </form>
  );
}
