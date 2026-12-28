import { useState } from 'react';
import { Plus, Shield, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import {
  CardAmount,
  MONEY,
  MoneyHead,
  needsActionFirst,
  PatientCell,
  RowsSkeleton,
} from '@/components/billing/BillingTable';
import { ChooseInvoice } from '@/components/billing/ChooseInvoice';
import { PaymentDialog } from '@/components/billing/PaymentDialog';
import { DataError } from '@/components/common/DataStatus';
import { fullName } from '@/components/patients/patientFormat';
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
import { balanceOf, type Invoice, type Payment } from '@/hooks/useBilling';
import {
  useClaimActions,
  useInsuranceClaims,
  type ClaimStatus,
  type InsuranceClaim,
} from '@/hooks/useInsuranceClaims';
import { toMoney } from '@/lib/clinical/billingMath';
import { formatCurrency } from '@/lib/format';
import type { Patient } from '@/lib/hooks/patients';

const STATUS: Record<ClaimStatus, { label: string; variant: BadgeProps['variant'] }> = {
  pending: { label: 'Not sent', variant: 'warning' },
  submitted: { label: 'Sent', variant: 'secondary' },
  in_review: { label: 'Under review', variant: 'secondary' },
  approved: { label: 'Approved', variant: 'success' },
  partially_approved: { label: 'Partly approved', variant: 'success' },
  denied: { label: 'Refused', variant: 'destructive' },
  appealed: { label: 'Appealed', variant: 'secondary' },
  paid: { label: 'Paid', variant: 'secondary' },
};

const NEEDS_US: ClaimStatus[] = ['pending', 'denied', 'approved', 'partially_approved'];
const isApproved = ({ status }: InsuranceClaim) =>
  status === 'approved' || status === 'partially_approved';

export function ClaimsTab({ canTakePayment }: { canTakePayment: boolean }) {
  const { data: claims, isError, refetch } = useInsuranceClaims();
  const { advance } = useClaimActions();
  const [isCreating, setIsCreating] = useState(false);
  const [answering, setAnswering] = useState<InsuranceClaim | null>(null);
  const [paying, setPaying] = useState<InsuranceClaim | null>(null);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);

  const move = (claim: InsuranceClaim, status: 'submitted' | 'appealed') =>
    advance.mutate(
      { claim, step: { status } },
      { onError: (error) => toast.error('Claim not changed', { description: error.message }) }
    );

  const paid = (claim: InsuranceClaim, payments: Payment[]) =>
    advance.mutate(
      {
        claim,
        step: { status: 'paid', paidNow: payments.reduce((sum, { amount }) => sum + amount, 0) },
      },
      {
        onError: () =>
          toast.error('The payment is saved, but the claim still shows "Approved"', {
            description: 'Do not record the payment again.',
          }),
      }
    );

  const actions = (claim: InsuranceClaim) => {
    if (!canTakePayment) return null;
    const about = <span className="sr-only"> for claim {claim.claim_number}</span>;
    const isMoving = advance.isPending && advance.variables?.claim.id === claim.id;
    if (claim.status === 'pending' || claim.status === 'denied')
      return (
        <Button
          size="sm"
          variant="outline"
          loading={isMoving}
          disabled={advance.isPending}
          onClick={() => move(claim, claim.status === 'pending' ? 'submitted' : 'appealed')}
        >
          {claim.status === 'pending' ? 'Mark as sent' : 'Mark as appealed'}
          {about}
        </Button>
      );
    if (isApproved(claim))
      return (
        claim.invoice_id && (
          <Button
            size="sm"
            variant="outline"
            disabled={advance.isPending}
            onClick={() => {
              setPaying(claim);
              setIsPaymentOpen(true);
            }}
          >
            Record insurer payment
            {about}
          </Button>
        )
      );
    if (claim.status === 'paid') return null;
    return (
      <Button size="sm" variant="outline" onClick={() => setAnswering(claim)}>
        Enter the answer
        {about}
      </Button>
    );
  };

  const renderList = () => {
    if (isError) return <DataError resource="insurance claims" onRetry={() => void refetch()} />;
    if (!claims) return <RowsSkeleton label="Loading insurance claims" />;
    if (claims.length === 0)
      return (
        <EmptyState
          icon={Shield}
          className="surface"
          title="No insurance claims yet"
          description="Write a claim down here to follow it until the insurer pays."
        />
      );
    const rows = needsActionFirst(claims, ({ status }) => NEEDS_US.includes(status)).map(
      (claim) => ({
        claim,
        status: (
          <>
            <Badge variant={STATUS[claim.status]?.variant ?? 'outline'}>
              {STATUS[claim.status]?.label ?? claim.status}
            </Badge>
            {claim.denial_reason && (
              <span className="mt-1 block max-w-64 whitespace-normal break-words text-sm">
                {claim.denial_reason}
              </span>
            )}
          </>
        ),
        approved: claim.approved_amount === null ? '—' : formatCurrency(claim.approved_amount),
      })
    );
    return (
      <>
        <TableCardList className="md:grid lg:hidden">
          {rows.map(({ claim, status, approved }) => (
            <TableCard
              key={claim.id}
              title={<PatientCell patient={claim.patient} />}
              fields={[
                {
                  label: 'Claimed',
                  value: <CardAmount>{formatCurrency(claim.claim_amount)}</CardAmount>,
                },
                { label: 'Status', value: status },
                { label: 'Insurer', value: claim.insurance_provider },
                { label: 'Approved', value: <span className="tabular-nums">{approved}</span> },
                {
                  label: 'Claim',
                  value: <span className="identifier break-all">{claim.claim_number}</span>,
                },
                {
                  label: 'Policy',
                  value: <span className="identifier break-all">{claim.policy_number ?? '—'}</span>,
                },
              ]}
              actions={actions(claim)}
            />
          ))}
        </TableCardList>
        <div className="surface hidden lg:block">
          <Table scrollLabel="Insurance claims">
            <TableHeader>
              <TableRow>
                <TableHead>Claim</TableHead>
                <TableHead>Patient</TableHead>
                <TableHead>Status</TableHead>
                <MoneyHead>Claimed</MoneyHead>
                <MoneyHead>Approved</MoneyHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ claim, status, approved }) => (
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
                  <TableCell>{status}</TableCell>
                  <TableCell className={`${MONEY} font-semibold`}>
                    {formatCurrency(claim.claim_amount)}
                  </TableCell>
                  <TableCell className={MONEY}>{approved}</TableCell>
                  <TableCell>
                    <div className="flex justify-end">{actions(claim)}</div>
                  </TableCell>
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
        <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">
          The app does not send claims. File them with the insurer and write the answer here.
        </p>
        {canTakePayment && (
          <Button variant="outline" onClick={() => setIsCreating(true)}>
            <Plus />
            New claim
          </Button>
        )}
      </div>
      {renderList()}

      <Dialog open={isCreating} onOpenChange={setIsCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New insurance claim</DialogTitle>
            <DialogDescription>
              This writes the claim down here. It does not send it to the insurer.
            </DialogDescription>
          </DialogHeader>
          <ChooseInvoice onCancel={() => setIsCreating(false)}>
            {(invoice, patient) => (
              <ClaimForm
                key={invoice.id}
                invoice={invoice}
                patient={patient}
                onClose={() => setIsCreating(false)}
              />
            )}
          </ChooseInvoice>
        </DialogContent>
      </Dialog>

      <Dialog open={!!answering} onOpenChange={(next) => !next && setAnswering(null)}>
        <DialogContent>
          {answering && <AnswerForm claim={answering} onClose={() => setAnswering(null)} />}
        </DialogContent>
      </Dialog>

      <PaymentDialog
        open={isPaymentOpen}
        onOpenChange={setIsPaymentOpen}
        invoiceId={paying?.invoice_id}
        start={{
          amount: paying?.approved_amount ?? undefined,
          method: 'insurance',
          reference: paying?.claim_number,
        }}
        onSaved={(payments) => paying && paid(paying, payments)}
      />
    </div>
  );
}

const ICD10 = /^[A-Z]\d[0-9A-Z](\.[0-9A-Z]{1,4})?$/;
const COMMON_INSURERS = [
  'Ayushman Bharat PM-JAY',
  'CGHS',
  'ESIC',
  'Star Health',
  'HDFC ERGO',
  'ICICI Lombard',
  'Care Health',
  'Niva Bupa',
];
/** Older patient records hold text that this browser cannot decrypt. */
const known = (value: string | null | undefined) => (value?.startsWith('[') ? '' : (value ?? ''));

function ClaimForm({
  invoice,
  patient,
  onClose,
}: {
  invoice: Invoice;
  patient: Patient;
  onClose: () => void;
}) {
  const { create } = useClaimActions();
  const [form, setForm] = useState({
    insurer: known(patient.insurance_provider),
    policy: known(patient.insurance_policy_number),
    group: known(patient.insurance_group_number),
    amount: String(balanceOf(invoice)),
    diagnosis: '',
    preAuth: '',
    notes: '',
  });
  const [tried, setTried] = useState(false);
  const code = form.diagnosis.trim().toUpperCase();
  const amount = Number(form.amount);
  const problems: Partial<Record<keyof typeof form, string>> = {
    ...(!form.insurer.trim() && { insurer: 'Enter the insurer or scheme.' }),
    ...(!(amount > 0 && amount <= invoice.total) && {
      amount: `Enter an amount up to the invoice total, ${formatCurrency(invoice.total)}.`,
    }),
    ...(code && !ICD10.test(code) && { diagnosis: 'A code looks like I10, E11.9 or J18.9.' }),
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    const [first] = Object.keys(problems);
    if (first) {
      document.getElementById(`claim-${first}`)?.focus();
      return;
    }
    const notes = [form.preAuth.trim() && `Pre-authorisation ${form.preAuth.trim()}`, form.notes]
      .filter((note) => note && note.trim())
      .join('. ');
    create.mutate(
      {
        patientId: patient.id,
        invoiceId: invoice.id,
        insurer: form.insurer.trim(),
        policyNumber: form.policy.trim() || undefined,
        groupNumber: form.group.trim() || undefined,
        amount,
        diagnosisCode: code || undefined,
        notes: notes || undefined,
      },
      { onSuccess: onClose }
    );
  };

  const field = (name: keyof typeof form, label: string, props?: React.ComponentProps<'input'>) => {
    const problem = tried ? problems[name] : undefined;
    return (
      <div className="min-w-0 space-y-2">
        <Label htmlFor={`claim-${name}`}>{label}</Label>
        <Input
          id={`claim-${name}`}
          autoComplete="off"
          disabled={create.isPending}
          aria-invalid={!!problem}
          aria-describedby={problem ? `claim-${name}-error` : undefined}
          value={form[name]}
          onChange={(event) => setForm({ ...form, [name]: event.target.value })}
          {...props}
        />
        {problem && (
          <p id={`claim-${name}-error`} className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid min-w-0 gap-5">
      {field('insurer', 'Insurer or scheme', { list: 'claim-insurers', 'aria-required': true })}
      <datalist id="claim-insurers">
        {COMMON_INSURERS.map((insurer) => (
          <option key={insurer} value={insurer} />
        ))}
      </datalist>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {field('policy', 'Policy number', { className: 'identifier' })}
        {field('group', 'Group or card number', { className: 'identifier' })}
        {field('amount', 'Claim amount (₹)', {
          type: 'number',
          inputMode: 'decimal',
          step: '0.01',
          min: '0',
          className: 'tabular-nums',
          'aria-required': true,
        })}
        {field('preAuth', 'Pre-authorisation number, optional', { className: 'identifier' })}
        {field('diagnosis', 'Diagnosis code (ICD-10), optional', { className: 'identifier' })}
        {field('notes', 'Notes, optional')}
      </div>
      {create.isError && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Claim not saved</AlertTitle>
          <AlertDescription>{create.error.message}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={create.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending}>
          Save claim
        </Button>
      </DialogFooter>
    </form>
  );
}

type Answer = 'approved' | 'partially_approved' | 'denied';
const ANSWERS: { value: Answer; label: string }[] = [
  { value: 'approved', label: 'Approved' },
  { value: 'partially_approved', label: 'Partly approved' },
  { value: 'denied', label: 'Refused' },
];

function AnswerForm({ claim, onClose }: { claim: InsuranceClaim; onClose: () => void }) {
  const { advance } = useClaimActions();
  const [answer, setAnswer] = useState<Answer>('approved');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const approved = answer === 'approved' ? claim.claim_amount : toMoney(Number(amount) || 0);
  const problem =
    answer === 'denied'
      ? !reason.trim() && 'Write the reason the insurer gave.'
      : !(approved > 0 && approved <= claim.claim_amount) &&
        `Enter an amount up to ${formatCurrency(claim.claim_amount)}.`;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (problem) return;
    advance.mutate(
      {
        claim,
        step:
          answer === 'denied'
            ? { status: answer, reason: reason.trim() }
            : { status: answer, approvedAmount: approved },
      },
      { onSuccess: onClose }
    );
  };

  const isWrong = tried && !!problem;
  return (
    <form onSubmit={submit} noValidate className="grid min-w-0 gap-5">
      <DialogHeader>
        <DialogTitle>What did the insurer answer?</DialogTitle>
        <DialogDescription>
          {claim.patient ? `${fullName(claim.patient)}, ` : ''}claim{' '}
          <span className="identifier">{claim.claim_number}</span>,{' '}
          {formatCurrency(claim.claim_amount)} from {claim.insurance_provider}
        </DialogDescription>
      </DialogHeader>
      <SegmentedControl
        label="Answer of the insurer"
        className="flex-wrap justify-self-start"
        value={answer}
        onValueChange={setAnswer}
        options={ANSWERS}
      />
      {answer !== 'approved' && (
        <div className="space-y-2">
          <Label htmlFor="claim-answer">
            {answer === 'denied' ? 'Reason' : 'Approved amount (₹)'}
          </Label>
          <Input
            key={answer}
            id="claim-answer"
            autoComplete="off"
            aria-required
            aria-invalid={isWrong}
            aria-describedby={isWrong ? 'claim-answer-error' : undefined}
            {...(answer === 'denied'
              ? { value: reason, onChange: (event) => setReason(event.target.value) }
              : {
                  type: 'number',
                  inputMode: 'decimal',
                  step: '0.01',
                  min: '0',
                  className: 'tabular-nums',
                  value: amount,
                  onChange: (event) => setAmount(event.target.value),
                })}
          />
          {isWrong && (
            <p id="claim-answer-error" className="text-sm text-destructive">
              {problem}
            </p>
          )}
        </div>
      )}
      {advance.isError && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Answer not saved</AlertTitle>
          <AlertDescription>{advance.error.message}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={advance.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={advance.isPending}>
          Save the answer
        </Button>
      </DialogFooter>
    </form>
  );
}
