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
import { SearchField } from '@/components/patients/SearchField';
import { formatClock, formatDay } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Stepper } from '@/components/ui/stepper';
import { AlertTriangle, UserSearch, Zap } from 'lucide-react';
import { useSearchPatients } from '@/lib/hooks/patients';
import { useTodayAppointments, type Appointment } from '@/lib/hooks/appointments';
import { PriorityLevel } from '@/hooks/useQueue';
import { useUnifiedCheckIn } from '@/hooks/useUnifiedCheckIn';
import { formatCurrency } from '@/lib/format';
import { toast } from 'sonner';
import {
  CHECK_IN_PROGRESS_STEPS,
  INITIAL_CHECK_IN_STEP,
  backTarget,
  transition,
  type CheckInStep,
} from './checkInFlow';
import { QueueTokenResult } from './QueueTokenResult';

const STEP_LABELS = { search: 'Find', verify: 'Verify', insurance: 'Insurance', copay: 'Co-pay' };
const STEPS = CHECK_IN_PROGRESS_STEPS.map((id) => ({ id, label: STEP_LABELS[id] }));

const STEP_TEXT: Record<CheckInStep, { title: string; description: string }> = {
  search: { title: 'Find Patient', description: 'Search by name, MRN or phone.' },
  verify: {
    title: 'Verify Patient',
    description: 'Confirm who this is, then screen for infection.',
  },
  insurance: {
    title: 'Insurance Verification',
    description: 'Check the details on file against the card.',
  },
  copay: {
    title: 'Co-pay and summary',
    description: 'Note any co-pay, then add the patient to the queue.',
  },
  complete: { title: 'Check-In Complete!', description: 'Tell the patient their queue number.' },
};

interface PatientCheckInModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface SelectedPatient {
  id: string;
  first_name: string;
  last_name: string;
  mrn: string;
  date_of_birth: string;
  phone: string | null;
  insurance_provider: string | null;
  insurance_policy_number: string | null;
  insurance_group_number: string | null;
  insurance_status?: string;
  last_visit?: string;
}

export function PatientCheckInModal({ open, onOpenChange }: PatientCheckInModalProps) {
  const [step, setStep] = useState<CheckInStep>(INITIAL_CHECK_IN_STEP);
  // All forward/back moves go through the transition table in checkInFlow.ts.
  const goTo = (next: CheckInStep) => setStep((current) => transition(current, next));
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<SelectedPatient | null>(null);
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
  const [identityVerified, setIdentityVerified] = useState(false);
  const [insuranceVerified, setInsuranceVerified] = useState(false);
  const [copayAmount, setCopayAmount] = useState('');
  const [copayCollected, setCopayCollected] = useState(false);
  const [priority, setPriority] = useState<PriorityLevel>('normal');
  const [isWalkIn, setIsWalkIn] = useState(false);
  const [completedQueueNumber, setCompletedQueueNumber] = useState<number | null>(null);
  const [isolationRequired, setIsolationRequired] = useState(false);
  const [isolationReason, setIsolationReason] = useState('');

  const {
    data: searchResults = [],
    isLoading: isSearching,
    isError: searchFailed,
    refetch: retrySearch,
  } = useSearchPatients(searchTerm);
  const {
    data: todayAppointments = [],
    isError: appointmentsFailed,
    refetch: retryAppointments,
  } = useTodayAppointments();
  const { checkIn, isPending } = useUnifiedCheckIn();

  // Check if patient is eligible for express check-in
  const isEligibleForExpressCheckIn = (patient: SelectedPatient) => {
    return (
      patient.insurance_provider &&
      patient.insurance_policy_number &&
      patient.insurance_status === 'active' &&
      patient.last_visit // Has visited before
    );
  };

  // Handle express check-in
  const handleExpressCheckIn = async (patient: SelectedPatient, appointment?: Appointment) => {
    try {
      const queueNumber = await checkIn({
        patient,
        appointmentId: appointment?.id,
        priority: isolationRequired ? 'urgent' : priority,
        isWalkIn: !appointment,
        isolationRequired,
        notes: isolationReason ? `Infection screening: ${isolationReason}` : undefined,
      });
      setCompletedQueueNumber(queueNumber);
      goTo('complete');
    } catch (error) {
      toast.error('Express check-in failed');
    }
  };

  // Reset on close
  useEffect(() => {
    if (!open) {
      setStep(INITIAL_CHECK_IN_STEP);
      setSearchTerm('');
      setSelectedPatient(null);
      setSelectedAppointment(null);
      setIdentityVerified(false);
      setInsuranceVerified(false);
      setCopayAmount('');
      setCopayCollected(false);
      setPriority('normal');
      setIsWalkIn(false);
      setCompletedQueueNumber(null);
      setIsolationRequired(false);
      setIsolationReason('');
    }
  }, [open]);

  // Find patient's appointment for today
  const patientAppointments = selectedPatient
    ? todayAppointments.filter(
        (apt) => apt.patient_id === selectedPatient.id && apt.status === 'scheduled'
      )
    : [];

  const handleSelectPatient = (patient: SelectedPatient) => {
    setSelectedPatient(patient);
    const appointments = todayAppointments.filter(
      (apt) => apt.patient_id === patient.id && apt.status === 'scheduled'
    );
    if (appointments.length === 1) {
      setSelectedAppointment(appointments[0]);
      setIsWalkIn(false);
    } else if (appointments.length === 0) {
      // Auto-enable walk-in for patients with no scheduled appointment.
      setIsWalkIn(true);
    }
    goTo('verify');
  };

  useEffect(() => {
    if (!selectedPatient) return;

    const hasScheduledAppointment = todayAppointments.some(
      (apt) => apt.patient_id === selectedPatient.id && apt.status === 'scheduled'
    );

    if (!hasScheduledAppointment) {
      setIsWalkIn(true);
    }
  }, [selectedPatient, todayAppointments]);

  const handleVerifyIdentity = () => {
    if (!identityVerified) {
      toast.error('Please verify patient identity');
      return;
    }
    goTo('insurance');
  };

  const handleVerifyInsurance = () => {
    goTo('copay');
  };

  const handleCompleteCheckIn = async () => {
    if (!selectedPatient) return;

    try {
      const checkInPayload = {
        patient: selectedPatient,
        priority:
          isolationRequired && (priority === 'normal' || priority === 'high')
            ? ('urgent' as PriorityLevel)
            : priority,
        isolationRequired,
        notes: isolationReason ? `Infection screening: ${isolationReason}` : undefined,
      };

      if (selectedAppointment) {
        const queueNumber = await checkIn({
          ...checkInPayload,
          appointmentId: selectedAppointment.id,
        });
        setCompletedQueueNumber(queueNumber);
      } else if (isWalkIn) {
        const queueNumber = await checkIn({
          ...checkInPayload,
          isWalkIn: true,
        });
        setCompletedQueueNumber(queueNumber);
      } else {
        // Safety fallback: if no appointment is available, continue as walk-in.
        setIsWalkIn(true);
        const queueNumber = await checkIn({
          ...checkInPayload,
          isWalkIn: true,
        });
        setCompletedQueueNumber(queueNumber);
      }
      goTo('complete');
    } catch (error) {
      // Error is handled by the mutation
    }
  };

  const patientName = `${selectedPatient?.first_name ?? ''} ${selectedPatient?.last_name ?? ''}`;

  // A failed lookup would otherwise look like "no appointment today" and make everyone a walk-in.
  const appointmentsError = appointmentsFailed && (
    <DataError
      resource="today's appointments. A booked patient may be shown as a walk-in"
      onRetry={() => void retryAppointments()}
    />
  );

  const renderSearchStep = () => (
    <div className="space-y-3">
      <SearchField
        label="Search patients by name, MRN or phone"
        placeholder="Name, MRN or phone"
        value={searchTerm}
        onChange={setSearchTerm}
      />
      {appointmentsError}
      {searchFailed ? (
        <DataError resource="matching patients" onRetry={() => void retrySearch()} />
      ) : isSearching ? (
        <div role="status" aria-label="Searching patients" className="space-y-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : searchResults.length > 0 ? (
        <ul className="max-h-80 divide-y overflow-y-auto rounded-xl border">
          {searchResults.map((patient) => {
            const eligibleForExpress = isEligibleForExpressCheckIn(patient as SelectedPatient);
            const appointments = todayAppointments.filter(
              (apt) => apt.patient_id === patient.id && apt.status === 'scheduled'
            );
            const nameId = `check-in-patient-${patient.id}`;
            const dob = formatDay(patient.date_of_birth);

            return (
              <li key={patient.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
                <div className="min-w-0 flex-1 basis-48 text-sm">
                  <p id={nameId} className="break-words font-medium">
                    {patient.first_name} {patient.last_name}
                  </p>
                  <p className="text-muted-foreground">
                    <span className="identifier">{patient.mrn}</span>
                    {dob && `, born ${dob}`}
                  </p>
                  {appointments.length > 0 && (
                    <p>
                      Appointment today at{' '}
                      <span className="tabular-nums">
                        {appointments.map((apt) => formatClock(apt.scheduled_time)).join(', ')}
                      </span>
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  {eligibleForExpress && (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-describedby={nameId}
                      onClick={() =>
                        handleExpressCheckIn(
                          patient as SelectedPatient,
                          appointments.length === 1 ? appointments[0] : undefined
                        )
                      }
                    >
                      <Zap />
                      Express
                    </Button>
                  )}
                  <Button
                    size="sm"
                    aria-describedby={nameId}
                    onClick={() => handleSelectPatient(patient as SelectedPatient)}
                  >
                    Check-In
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : searchTerm.length >= 2 ? (
        <EmptyState
          icon={UserSearch}
          size="sm"
          title={`No patient matches "${searchTerm}"`}
          description="Check the spelling, or register them as a walk-in."
        />
      ) : null}
    </div>
  );

  const renderVerifyStep = () => (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-muted p-4 text-sm">
        <div className="col-span-2 min-w-0">
          <dt className="sr-only">Name</dt>
          <dd className="break-words text-lg font-semibold">{patientName}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground">MRN</dt>
          <dd className="identifier break-all">{selectedPatient?.mrn}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground">Date of birth</dt>
          <dd className="font-medium">
            {formatDay(selectedPatient?.date_of_birth) || 'Not on record'}
          </dd>
        </div>
        {selectedPatient?.phone && (
          <div className="col-span-2 min-w-0">
            <dt className="text-muted-foreground">Phone</dt>
            <dd className="font-medium tabular-nums">{selectedPatient.phone}</dd>
          </div>
        )}
      </dl>

      <div className="flex items-start gap-3">
        <Checkbox
          id="identityVerified"
          className="mt-0.5"
          checked={identityVerified}
          aria-describedby="identityVerified-help"
          onCheckedChange={(checked) => setIdentityVerified(checked as boolean)}
        />
        <div className="min-w-0 space-y-1">
          <Label htmlFor="identityVerified" className="leading-snug">
            I have verified the patient&apos;s identity
          </Label>
          <p id="identityVerified-help" className="text-sm text-muted-foreground">
            Photo ID, date of birth or a scanned document. Needed before you can continue.
          </p>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-warning-border bg-warning-subtle p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden="true" />
          Infection screening and isolation protocol
        </h3>
        <div className="flex items-start gap-3">
          <Checkbox
            id="isolationRequired"
            className="mt-0.5"
            checked={isolationRequired}
            aria-describedby="isolationRequired-help"
            onCheckedChange={(checked) => {
              const val = checked === true;
              setIsolationRequired(val);
              if (val && (priority === 'normal' || priority === 'high')) {
                setPriority('urgent');
              }
            }}
          />
          <div className="min-w-0 space-y-1">
            <Label htmlFor="isolationRequired" className="leading-snug">
              Suspected acute respiratory infection / Airborne or droplet isolation required
            </Label>
            <p id="isolationRequired-help" className="text-sm text-muted-foreground">
              Flags patient with [ISOLATION REQUIRED] badge and automatically elevates triage
              priority to Urgent.
            </p>
          </div>
        </div>
        {isolationRequired && (
          <div className="space-y-2">
            <Label htmlFor="isolationReason">Isolation reason or symptoms</Label>
            <Input
              id="isolationReason"
              value={isolationReason}
              aria-describedby="isolationReason-help"
              onChange={(e) => setIsolationReason(e.target.value)}
            />
            <p id="isolationReason-help" className="text-sm text-muted-foreground">
              For example high fever, persistent cough, rash, travel history, suspected influenza or
              COVID.
            </p>
          </div>
        )}
      </div>

      {appointmentsError}

      {patientAppointments.length > 0 ? (
        <div className="space-y-2">
          <Label htmlFor="check-in-appointment">Appointment</Label>
          <Select
            value={selectedAppointment?.id || ''}
            onValueChange={(value) => {
              const apt = patientAppointments.find((a) => a.id === value);
              setSelectedAppointment(apt || null);
            }}
          >
            <SelectTrigger id="check-in-appointment">
              <SelectValue placeholder="Choose an appointment" />
            </SelectTrigger>
            <SelectContent>
              {patientAppointments.map((apt) => (
                <SelectItem key={apt.id} value={apt.id}>
                  {formatClock(apt.scheduled_time)}, {apt.appointment_type}
                  {apt.doctor && ` with Dr. ${apt.doctor.last_name}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="check-in-priority">Walk-in priority</Label>
          <Select value={priority} onValueChange={(v) => setPriority(v as PriorityLevel)}>
            <SelectTrigger id="check-in-priority" aria-describedby="check-in-priority-help">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
              <SelectItem value="emergency">Emergency</SelectItem>
            </SelectContent>
          </Select>
          <p id="check-in-priority-help" className="text-sm text-muted-foreground">
            No scheduled appointment today, so they join the queue as a walk-in.
          </p>
        </div>
      )}
    </div>
  );

  const renderInsuranceStep = () => (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-muted p-4 text-sm">
        <div className="col-span-2 min-w-0">
          <dt className="text-muted-foreground">Provider</dt>
          <dd className="break-words font-medium">
            {selectedPatient?.insurance_provider || 'Not on file'}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground">Policy number</dt>
          <dd className="identifier break-all">
            {selectedPatient?.insurance_policy_number || 'Not on file'}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-muted-foreground">Group number</dt>
          <dd className="identifier break-all">
            {selectedPatient?.insurance_group_number || 'Not on file'}
          </dd>
        </div>
      </dl>
      <div className="flex items-start gap-3">
        <Checkbox
          id="insuranceVerified"
          className="mt-0.5"
          checked={insuranceVerified}
          onCheckedChange={(checked) => setInsuranceVerified(checked as boolean)}
        />
        <Label htmlFor="insuranceVerified" className="leading-snug">
          Insurance information verified and up to date
        </Label>
      </div>
    </div>
  );

  const renderCopayStep = () => (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="copayAmount">Co-pay amount (₹)</Label>
        <Input
          id="copayAmount"
          type="number"
          inputMode="decimal"
          className="tabular-nums sm:w-1/2"
          value={copayAmount}
          aria-describedby="copayAmount-help"
          onChange={(e) => setCopayAmount(e.target.value)}
        />
        <p id="copayAmount-help" className="text-sm text-muted-foreground">
          For this summary only. Record the payment itself in Billing.
        </p>
      </div>
      <div className="flex items-start gap-3">
        <Checkbox
          id="copayCollected"
          className="mt-0.5"
          checked={copayCollected}
          onCheckedChange={(checked) => setCopayCollected(checked as boolean)}
        />
        <Label htmlFor="copayCollected" className="leading-snug">
          {copayAmount
            ? `Co-pay of ${formatCurrency(copayAmount)} collected`
            : 'No co-pay required'}
        </Label>
      </div>

      <section aria-labelledby="check-in-summary">
        <h3 id="check-in-summary" className="text-sm font-semibold">
          Check-in summary
        </h3>
        <dl className="mt-2 divide-y text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:py-2 [&_dd]:min-w-0 [&_dd]:break-words [&_dd]:text-right [&_dt]:shrink-0 [&_dt]:text-muted-foreground">
          <div>
            <dt>Patient</dt>
            <dd className="font-medium">{patientName}</dd>
          </div>
          <div>
            <dt>Visit</dt>
            <dd>
              {selectedAppointment
                ? `Appointment at ${formatClock(selectedAppointment.scheduled_time)}`
                : 'Walk-in'}
            </dd>
          </div>
          <div>
            <dt>Insurance</dt>
            <dd>{insuranceVerified ? 'Verified' : 'Not verified'}</dd>
          </div>
          <div>
            <dt>Co-pay</dt>
            <dd className="tabular-nums">
              {copayCollected && copayAmount ? formatCurrency(copayAmount) : 'None'}
            </dd>
          </div>
          {isolationRequired && (
            <div className="font-medium text-destructive">
              <dt className="!text-destructive">Infection control</dt>
              <dd>Isolation required{isolationReason ? ` (${isolationReason})` : ''}</dd>
            </div>
          )}
        </dl>
      </section>
    </div>
  );

  const { title, description } = STEP_TEXT[step];
  const back = backTarget(step);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {step !== 'complete' && (
          <Stepper
            label="Check-in progress"
            steps={STEPS}
            current={STEPS.findIndex((s) => s.id === step)}
          />
        )}

        {step === 'search' && renderSearchStep()}
        {step === 'verify' && renderVerifyStep()}
        {step === 'insurance' && renderInsuranceStep()}
        {step === 'copay' && renderCopayStep()}
        {step === 'complete' && (
          <QueueTokenResult patientName={patientName} queueNumber={completedQueueNumber} />
        )}

        <DialogFooter>
          {step !== 'complete' && (
            <Button
              variant={back ? 'ghost' : 'outline'}
              onClick={() => onOpenChange(false)}
              className={back ? 'sm:mr-auto' : undefined}
            >
              Cancel
            </Button>
          )}
          {back && (
            <Button variant="outline" onClick={() => goTo(back)}>
              Back
            </Button>
          )}
          {step === 'verify' && (
            <Button onClick={handleVerifyIdentity} disabled={!identityVerified}>
              Continue
            </Button>
          )}
          {step === 'insurance' && <Button onClick={handleVerifyInsurance}>Continue</Button>}
          {step === 'copay' && (
            <Button onClick={handleCompleteCheckIn} loading={isPending}>
              Complete Check-In
            </Button>
          )}
          {step === 'complete' && (
            <Button onClick={() => onOpenChange(false)} className="w-full">
              Done
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
