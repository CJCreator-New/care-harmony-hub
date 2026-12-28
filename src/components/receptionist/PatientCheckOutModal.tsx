import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { DataError } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { Stepper } from '@/components/ui/stepper';
import { Textarea } from '@/components/ui/textarea';
import { Calendar as CalendarIcon, CheckCircle2, ChevronRight, Users } from 'lucide-react';
import { useActiveQueue, useCompleteService, QueueEntry } from '@/hooks/useQueue';
import { useInvoices, useRecordPayment } from '@/hooks/useBilling';
import { format, addDays } from 'date-fns';
import { formatCurrency } from '@/lib/format';
import {
  CHECK_OUT_PROGRESS_STEPS,
  INITIAL_CHECK_OUT_STEP,
  backTarget,
  transition,
  type CheckOutStep,
} from './checkOutFlow';

const STEP_LABELS = {
  summary: 'Visit',
  billing: 'Billing',
  payment: 'Payment',
  followup: 'Follow-up',
};
const STEPS = CHECK_OUT_PROGRESS_STEPS.map((id) => ({ id, label: STEP_LABELS[id] }));

const STEP_TITLES: Record<CheckOutStep, string> = {
  summary: 'Visit Summary',
  billing: 'Billing',
  payment: 'Payment Collection',
  followup: 'Follow-up',
  complete: 'Check-Out Complete!',
};

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'check', label: 'Cheque' },
];

const FOLLOW_UP_PRESETS = [
  { days: 7, label: '1 week' },
  { days: 14, label: '2 weeks' },
  { days: 30, label: '1 month' },
  { days: 90, label: '3 months' },
];

const clock = (iso: string | null | undefined) => (iso ? format(new Date(iso), 'HH:mm') : '—');

/** Label left, value right. */
const ROWS =
  'divide-y text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:py-2 [&_dd]:min-w-0 [&_dd]:break-words [&_dd]:text-right [&_dt]:shrink-0 [&_dt]:text-muted-foreground';

interface PatientCheckOutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  queueEntry?: QueueEntry | null;
}

export function PatientCheckOutModal({
  open,
  onOpenChange,
  queueEntry,
}: PatientCheckOutModalProps) {
  const [step, setStep] = useState<CheckOutStep>(INITIAL_CHECK_OUT_STEP);
  // All forward/back moves go through the transition table in checkOutFlow.ts.
  const goTo = (next: CheckOutStep) => setStep((current) => transition(current, next));
  const [selectedEntry, setSelectedEntry] = useState<QueueEntry | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [followUpDate, setFollowUpDate] = useState<Date | undefined>(undefined);
  const [followUpNotes, setFollowUpNotes] = useState('');
  const [needsFollowUp, setNeedsFollowUp] = useState(false);

  const {
    data: inServiceQueue = [],
    isLoading: queueLoading,
    isError: queueFailed,
    refetch: retryQueue,
  } = useActiveQueue();
  const completeService = useCompleteService();
  const recordPayment = useRecordPayment();
  const { data: allInvoices = [], isError: invoicesFailed, refetch: retryInvoices } = useInvoices();

  const inServicePatients = inServiceQueue.filter((q) => q.status === 'in_service');
  // The invoice a payment taken here is recorded against.
  const openInvoice = allInvoices.find(
    (inv) =>
      inv.patient_id === selectedEntry?.patient_id &&
      (inv.status === 'pending' || inv.status === 'partial')
  );

  // Reset on close
  useEffect(() => {
    if (!open) {
      setStep(INITIAL_CHECK_OUT_STEP);
      setSelectedEntry(null);
      setPaymentMethod('cash');
      setPaymentAmount('');
      setFollowUpDate(undefined);
      setFollowUpNotes('');
      setNeedsFollowUp(false);
    } else if (queueEntry) {
      setSelectedEntry(queueEntry);
    }
  }, [open, queueEntry]);

  const handleSelectPatient = (entry: QueueEntry) => {
    setSelectedEntry(entry);
    setStep(INITIAL_CHECK_OUT_STEP);
  };

  const handleCompleteCheckOut = async () => {
    if (!selectedEntry) return;

    try {
      // Record payment if an amount was entered
      if (paymentAmount && Number(paymentAmount) > 0) {
        if (openInvoice) {
          await recordPayment.mutateAsync({
            invoiceId: openInvoice.id,
            amount: Number(paymentAmount),
            paymentMethod,
          });
        }
      }

      await completeService.mutateAsync(selectedEntry.id);
      goTo('complete');
    } catch (error) {
      // Error handled by mutation
    }
  };

  const patientName = `${selectedEntry?.patient?.first_name ?? ''} ${selectedEntry?.patient?.last_name ?? ''}`;

  const renderPatientSelection = () =>
    queueFailed ? (
      <DataError resource="the queue" onRetry={() => void retryQueue()} />
    ) : queueLoading ? (
      <div role="status" aria-label="Loading patients in service" className="space-y-2">
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    ) : inServicePatients.length === 0 ? (
      <EmptyState
        icon={Users}
        size="sm"
        title="No patients in service"
        description="A patient can be checked out once their service has started."
      />
    ) : (
      <ul className="max-h-80 divide-y overflow-y-auto rounded-xl border">
        {inServicePatients.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              onClick={() => handleSelectPatient(entry)}
              className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors duration-press hover:bg-accent focus-visible:-outline-offset-2"
            >
              <span className="w-10 shrink-0 font-semibold tabular-nums">
                #{entry.queue_number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium">
                  {entry.patient?.first_name} {entry.patient?.last_name}
                </span>
                <span className="identifier block text-muted-foreground">{entry.patient?.mrn}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    );

  const renderSummaryStep = () => (
    <dl className={ROWS}>
      <div>
        <dt>Queue number</dt>
        <dd className="font-medium tabular-nums">#{selectedEntry?.queue_number}</dd>
      </div>
      <div>
        <dt>Checked in</dt>
        <dd className="tabular-nums">{clock(selectedEntry?.check_in_time)}</dd>
      </div>
      <div>
        <dt>Service started</dt>
        <dd className="tabular-nums">{clock(selectedEntry?.service_start_time)}</dd>
      </div>
      <div>
        <dt>Department</dt>
        <dd>{selectedEntry?.department || 'General'}</dd>
      </div>
    </dl>
  );

  const invoicesError = invoicesFailed && (
    <DataError resource="this patient's invoices" onRetry={() => void retryInvoices()} />
  );

  const renderBalance = () =>
    openInvoice && (
      <div className="rounded-xl bg-muted p-4">
        <p className="text-sm text-muted-foreground">
          Balance on invoice <span className="identifier">{openInvoice.invoice_number}</span>
        </p>
        <p className="break-words text-3xl font-semibold tabular-nums">
          {formatCurrency(openInvoice.total - openInvoice.paid_amount)}
        </p>
      </div>
    );

  const renderBillingStep = () => (
    <div className="space-y-4">
      {invoicesError || renderBalance() || (
        <p className="rounded-xl bg-muted p-4 text-sm">No open invoice for this patient yet.</p>
      )}
      <section aria-labelledby="check-out-charges">
        <h3 id="check-out-charges" className="text-sm font-semibold">
          Charges for this visit
        </h3>
        <dl className={ROWS}>
          {['Consultation fee', 'Lab tests', 'Medications'].map((charge) => (
            <div key={charge}>
              <dt>{charge}</dt>
              <dd>Pending</dd>
            </div>
          ))}
        </dl>
      </section>
      <p className="text-sm text-muted-foreground">
        The invoice is generated after the consultation notes are finalized. Billing then processes
        it.
      </p>
    </div>
  );

  const renderPaymentStep = () => (
    <div className="space-y-5">
      {invoicesError || renderBalance() || (
        <p className="rounded-xl border border-warning-border bg-warning-subtle p-4 text-sm">
          This patient has no open invoice, so an amount entered here is not recorded. Take the
          payment in Billing once the invoice exists.
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="check-out-amount">Payment amount (₹)</Label>
        <Input
          id="check-out-amount"
          type="number"
          inputMode="decimal"
          className="tabular-nums sm:w-1/2"
          value={paymentAmount}
          aria-describedby="check-out-amount-help"
          onChange={(e) => setPaymentAmount(e.target.value)}
        />
        <p id="check-out-amount-help" className="text-sm text-muted-foreground">
          Leave empty if no payment is being collected at this time.
        </p>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium" aria-hidden="true">
          Payment method
        </p>
        <SegmentedControl
          label="Payment method"
          value={paymentMethod}
          onValueChange={setPaymentMethod}
          options={PAYMENT_METHODS}
        />
      </div>
    </div>
  );

  const renderFollowUpStep = () => (
    <div className="space-y-5">
      <SegmentedControl
        label="Follow-up"
        value={needsFollowUp ? 'yes' : 'no'}
        onValueChange={(value) => setNeedsFollowUp(value === 'yes')}
        options={[
          { value: 'no', label: 'No follow-up needed' },
          { value: 'yes', label: 'Follow-up needed' },
        ]}
      />
      {needsFollowUp && (
        <>
          <p className="rounded-xl border border-warning-border bg-warning-subtle p-4 text-sm">
            This is a reminder for this screen only. Book the visit in Appointments after check-out.
          </p>
          <div className="space-y-2">
            <Label htmlFor="follow-up-date">Follow-up date</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  id="follow-up-date"
                  variant="outline"
                  className="w-full justify-start font-normal"
                >
                  <CalendarIcon />
                  {followUpDate ? format(followUpDate, 'EEE d MMM yyyy') : 'Choose a date'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={followUpDate}
                  onSelect={setFollowUpDate}
                  disabled={(date) => date < new Date()}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
            <div className="flex flex-wrap gap-2">
              {FOLLOW_UP_PRESETS.map(({ days, label }) => (
                <Button
                  key={days}
                  variant="ghost"
                  size="sm"
                  onClick={() => setFollowUpDate(addDays(new Date(), days))}
                >
                  In {label}
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="follow-up-notes">Notes (optional)</Label>
            <Textarea
              id="follow-up-notes"
              rows={2}
              value={followUpNotes}
              onChange={(e) => setFollowUpNotes(e.target.value)}
            />
          </div>
        </>
      )}
    </div>
  );

  const renderCompleteStep = () => (
    <div role="status" className="space-y-4 text-sm">
      <p className="flex items-center gap-2">
        <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
        <span className="min-w-0 break-words">{patientName} has been checked out.</span>
      </p>
      {needsFollowUp && followUpDate && (
        <p className="rounded-xl border border-warning-border bg-warning-subtle p-4">
          The follow-up on {format(followUpDate, 'd MMM yyyy')} is not booked yet. Book it in
          Appointments.
        </p>
      )}
    </div>
  );

  const isComplete = step === 'complete';
  const isPicking = !selectedEntry && !isComplete;
  const back = selectedEntry ? backTarget(step) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isPicking ? 'Check out a patient' : STEP_TITLES[step]}</DialogTitle>
          <DialogDescription className={isComplete ? 'sr-only' : undefined}>
            {isPicking ? (
              'Choose a patient who is in service.'
            ) : isComplete ? (
              'The visit is closed.'
            ) : (
              <>
                {patientName} <span className="identifier">{selectedEntry?.patient?.mrn}</span>
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {!isPicking && !isComplete && (
          <Stepper
            label="Check-out progress"
            steps={STEPS}
            current={STEPS.findIndex((s) => s.id === step)}
          />
        )}

        {isPicking ? (
          renderPatientSelection()
        ) : (
          <>
            {step === 'summary' && renderSummaryStep()}
            {step === 'billing' && renderBillingStep()}
            {step === 'payment' && renderPaymentStep()}
            {step === 'followup' && renderFollowUpStep()}
            {step === 'complete' && renderCompleteStep()}
          </>
        )}

        <DialogFooter>
          {!isComplete && (
            <Button
              variant={isPicking ? 'outline' : 'ghost'}
              onClick={() => onOpenChange(false)}
              className={isPicking ? undefined : 'sm:mr-auto'}
            >
              Cancel
            </Button>
          )}
          {back && (
            <Button variant="outline" onClick={() => goTo(back)}>
              Back
            </Button>
          )}
          {selectedEntry && step === 'summary' && (
            <Button onClick={() => goTo('billing')}>Continue</Button>
          )}
          {step === 'billing' && <Button onClick={() => goTo('payment')}>Continue</Button>}
          {step === 'payment' && <Button onClick={() => goTo('followup')}>Continue</Button>}
          {step === 'followup' && (
            <Button onClick={handleCompleteCheckOut} loading={completeService.isPending}>
              Complete Check-Out
            </Button>
          )}
          {isComplete && (
            <Button onClick={() => onOpenChange(false)} className="w-full">
              Done
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
