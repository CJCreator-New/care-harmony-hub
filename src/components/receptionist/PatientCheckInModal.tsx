import { useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { PatientRegistrationForm } from '@/components/patients/PatientRegistrationForm';
import {
  ESTIMATED_BIRTH_DATE,
  PRIORITIES,
  fromSearch,
  withIsolation,
  type VisitDetails,
} from '@/components/patients/PatientRegistrationRules';
import { PatientFacts, PatientSearch } from '@/components/patients/PatientSearch';
import { formatClock, formatDay, fullName } from '@/components/patients/patientFormat';
import { InfectionScreening } from '@/components/receptionist/InfectionScreening';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import type { PriorityLevel } from '@/hooks/useQueue';
import { useUnifiedCheckIn, type CheckInResult } from '@/hooks/useUnifiedCheckIn';
import { useTodayAppointments, type Appointment } from '@/lib/hooks/appointments';
import { usePatient, type Patient } from '@/lib/hooks/patients';

/** Not one of the appointments: the patient came without one. */
const NO_APPOINTMENT = 'none';

interface PatientCheckInModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Opens on this patient, so nobody has to search again. */
  patientId?: string;
  /** The appointment the patient came for. */
  appointmentId?: string;
  /** `register` opens on the registration form, for a person who is known to be new. */
  start?: 'find' | 'register';
  /** Offered after "Register only". */
  onBook?: (patient: Patient) => void;
}

type Step =
  | { name: 'find' }
  | { name: 'register' }
  | { name: 'visit'; patient?: Patient; entered?: VisitDetails; problem?: string }
  | { name: 'registered'; patient: Patient }
  | { name: 'queued'; patient: Patient; result: CheckInResult };

/**
 * Everyone who arrives goes through here: booked, walk-in or new. Find or register the person,
 * confirm who they are, screen for infection, and give them a queue number.
 */
export function PatientCheckInModal({ open, onOpenChange, ...flow }: PatientCheckInModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        {/* Mounted with the dialog, so every opening starts clean. */}
        <CheckInFlow flow={flow} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

const Heading = ({ title, description }: { title: string; description: string }) => (
  <DialogHeader>
    <DialogTitle className="break-words">{title}</DialogTitle>
    <DialogDescription>{description}</DialogDescription>
  </DialogHeader>
);

function CheckInFlow({
  flow,
  onClose,
}: {
  flow: Omit<PatientCheckInModalProps, 'open' | 'onOpenChange'>;
  onClose: () => void;
}) {
  // Kept from the moment of opening: the page clears its selection while the dialog fades out.
  const [{ patientId, appointmentId, start = 'find', onBook }] = useState(flow);
  const [step, setStep] = useState<Step>(
    patientId ? { name: 'visit' } : start === 'register' ? { name: 'register' } : { name: 'find' }
  );
  const [term, setTerm] = useState('');
  const appointments = useTodayAppointments();
  const { checkIn } = useUnifiedCheckIn();

  if (step.name === 'find') {
    const bookedAt = (patient: Patient) =>
      appointments.data?.find(
        (visit) => visit.patient_id === patient.id && visit.status === 'scheduled'
      )?.scheduled_time;
    return (
      <>
        <Heading
          title="Check in a patient"
          description="Search first, even for a new face: many people have a record from an earlier visit."
        />
        <PatientSearch
          term={term}
          onTermChange={setTerm}
          onChoose={(patient) => setStep({ name: 'visit', patient })}
          onRegister={() => setStep({ name: 'register' })}
          renderDetail={(patient) =>
            bookedAt(patient) && (
              <span className="block text-sm font-medium">
                Booked today at {formatClock(bookedAt(patient))}
              </span>
            )
          }
        />
      </>
    );
  }

  if (step.name === 'register') {
    return (
      <>
        <Heading
          title="Register a new patient"
          description="The name, age and sex are enough to start. The rest can follow."
        />
        <PatientRegistrationForm
          initial={fromSearch(term)}
          backLabel={start === 'register' ? 'Cancel' : 'Back to search'}
          onBack={start === 'register' ? onClose : () => setStep({ name: 'find' })}
          onUseExisting={(patient) => setStep({ name: 'visit', patient })}
          onRegistered={async (patient, visit) => {
            if (!visit) return setStep({ name: 'registered', patient });
            try {
              const result = await checkIn({
                patient,
                priority: visit.priority,
                reason: visit.reason,
                isolationRequired: visit.isolation,
                isolationReason: visit.isolationReason,
              });
              setStep({ name: 'queued', patient, result });
            } catch (error) {
              // The record exists now. Trying again must not register the person twice.
              setStep({
                name: 'visit',
                patient,
                entered: visit,
                problem: `${patient.first_name} is registered as ${patient.mrn}, but is not in the queue yet. ${messageOf(error)}`,
              });
            }
          }}
        />
      </>
    );
  }

  if (step.name === 'registered') {
    const { patient } = step;
    return (
      <>
        <Heading
          title={`${fullName(patient)} is registered`}
          description="They are not in the queue."
        />
        <p className="flex items-start gap-2 text-sm">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
          <span className="min-w-0">
            Write this number on their card.
            <PatientFacts patient={patient} />
          </span>
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {onBook && <Button onClick={() => onBook(patient)}>Book appointment</Button>}
        </DialogFooter>
      </>
    );
  }

  if (step.name === 'queued') {
    const { patient, result } = step;
    return (
      <>
        <Heading
          title={`${fullName(patient)} is in the queue`}
          description="Tell the patient their queue number."
        />
        <p role="status" className="py-2 text-center">
          <span className="block text-sm text-muted-foreground">Queue number</span>
          <span className="text-5xl font-semibold tabular-nums">#{result.queueNumber}</span>
        </p>
        {result.told === 0 && (
          <Alert variant="warning">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>No nurse has been told</AlertTitle>
            <AlertDescription>
              The patient shows in the queue, but the notice did not go out. Tell a nurse yourself.
            </AlertDescription>
          </Alert>
        )}
        {result.identityNotSaved && (
          <Alert variant="warning">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>The photo ID check was not saved</AlertTitle>
            <AlertDescription>
              The check-in stands. The full patient portal stays closed until the ID is recorded.
            </AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <VisitStep
      patientId={patientId}
      patient={step.patient}
      entered={step.entered}
      problem={step.problem}
      appointmentId={step.patient && step.patient.id !== patientId ? undefined : appointmentId}
      appointments={appointments}
      onBack={() => setStep({ name: 'find' })}
      onQueued={(patient, result) => setStep({ name: 'queued', patient, result })}
    />
  );
}

const messageOf = (error: unknown) =>
  error && typeof error === 'object' && 'message' in error && error.message
    ? String(error.message)
    : 'The connection failed.';

const describe = (visit: Appointment) =>
  [
    `${formatClock(visit.scheduled_time)}${visit.doctor ? ` with Dr ${fullName(visit.doctor)}` : ''}`,
    visit.reason_for_visit,
  ]
    .filter(Boolean)
    .join(': ');

interface VisitStepProps {
  patientId?: string;
  patient?: Patient;
  entered?: VisitDetails;
  problem?: string;
  appointmentId?: string;
  appointments: ReturnType<typeof useTodayAppointments>;
  onBack: () => void;
  onQueued: (patient: Patient, result: CheckInResult) => void;
}

/** Confirm who this is, screen for infection, choose the visit. */
function VisitStep({
  patientId,
  patient: given,
  entered,
  problem: firstProblem,
  appointmentId,
  appointments,
  onBack,
  onQueued,
}: VisitStepProps) {
  const record = usePatient(given ? undefined : patientId);
  const patient = given ?? record.data;
  const { checkIn } = useUnifiedCheckIn();

  const [confirmed, setConfirmed] = useState(false);
  const [idSeen, setIdSeen] = useState(false);
  const [chosenVisit, setChosenVisit] = useState(appointmentId);
  const [priority, setPriority] = useState<PriorityLevel | undefined>(entered?.priority);
  const [reason, setReason] = useState(entered?.reason ?? '');
  const [isolation, setIsolation] = useState(entered?.isolation ?? false);
  const [isolationReason, setIsolationReason] = useState(entered?.isolationReason ?? '');
  const [problem, setProblem] = useState(firstProblem);
  const [isSaving, setIsSaving] = useState(false);
  const [askedToConfirm, setAskedToConfirm] = useState(false);

  if (record.isError || (!given && record.isSuccess && !record.data)) {
    return (
      <>
        <Heading title="Check in" description="The patient record did not open." />
        <DataError resource="this patient" onRetry={() => void record.refetch()} />
      </>
    );
  }
  if (!patient) {
    return (
      <>
        <Heading title="Check in" description="Opening the patient record." />
        <div role="status" aria-label="Loading patient" className="space-y-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-32" />
        </div>
      </>
    );
  }

  const booked = (appointments.data ?? []).filter(
    (visit) =>
      visit.patient_id === patient.id &&
      (visit.status === 'scheduled' || visit.id === appointmentId)
  );
  // Until someone chooses, the visit is the appointment the patient has today, if there is one.
  const visitId = chosenVisit ?? booked[0]?.id ?? NO_APPOINTMENT;
  const appointment = booked.find((visit) => visit.id === visitId);
  // Without this list a booked patient would be added as a walk-in, and their appointment missed.
  const isListMissing = !appointmentId && !appointments.data;

  const submit = async () => {
    if (!confirmed) {
      setAskedToConfirm(true);
      return;
    }
    setProblem(undefined);
    setIsSaving(true);
    try {
      const result = await checkIn({
        patient,
        appointmentId: visitId === NO_APPOINTMENT ? undefined : visitId,
        priority,
        reason: reason || undefined,
        isolationRequired: isolation,
        isolationReason,
        identityChecked: idSeen,
      });
      onQueued(patient, result);
    } catch (error) {
      setProblem(messageOf(error));
      setIsSaving(false);
    }
  };

  return (
    <>
      <Heading
        title={`Check in ${fullName(patient)}`}
        description="Confirm who this is, then screen for infection."
      />
      <form
        noValidate
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <PatientFacts patient={patient} />
          <p className="text-sm">
            Born {formatDay(patient.date_of_birth) || 'on a date not on file'}
            {patient.notes?.includes(ESTIMATED_BIRTH_DATE) && ' (estimated from the age given)'}
          </p>
          <div className="flex items-start gap-3">
            <Checkbox
              id="identityConfirmed"
              className="mt-0.5"
              checked={confirmed}
              aria-required
              aria-invalid={askedToConfirm && !confirmed}
              aria-describedby={askedToConfirm && !confirmed ? 'identity-error' : undefined}
              onCheckedChange={(checked) => setConfirmed(checked === true)}
            />
            <div className="min-w-0 space-y-1">
              <Label htmlFor="identityConfirmed" className="leading-snug">
                The patient, or someone with them, gave this name and age
              </Label>
              {askedToConfirm && !confirmed && (
                <p id="identity-error" role="alert" className="text-sm text-destructive">
                  Ask for the full name and age, then tick this. It keeps two people with one name
                  apart.
                </p>
              )}
            </div>
          </div>
          {'is_identity_verified' in patient && patient.is_identity_verified === false && (
            <div className="flex items-start gap-3">
              <Checkbox
                id="photoIdSeen"
                className="mt-0.5"
                checked={idSeen}
                aria-describedby="photoIdSeen-help"
                onCheckedChange={(checked) => setIdSeen(checked === true)}
              />
              <div className="min-w-0 space-y-1">
                <Label htmlFor="photoIdSeen" className="leading-snug">
                  I have seen a photo ID that matches
                </Label>
                <p id="photoIdSeen-help" className="text-sm text-muted-foreground">
                  Optional. It opens their results and prescriptions in the patient portal.
                </p>
              </div>
            </div>
          )}
        </div>

        <InfectionScreening
          isolation={isolation}
          onIsolationChange={setIsolation}
          reason={isolationReason}
          onReasonChange={setIsolationReason}
        />

        {appointments.isError && isListMissing ? (
          <DataError resource="today's appointments" onRetry={() => void appointments.refetch()} />
        ) : isListMissing ? (
          <Skeleton className="h-11" />
        ) : (
          booked.length > 0 && (
            <fieldset className="space-y-1">
              <legend className="mb-1 text-sm font-medium">Here for</legend>
              <RadioGroup value={visitId} onValueChange={setChosenVisit} className="gap-1">
                {[
                  ...booked.map((visit) => [visit.id, describe(visit)]),
                  [NO_APPOINTMENT, 'Something else, without an appointment'],
                ].map(([id, label]) => (
                  <Label
                    key={id}
                    className="flex min-h-9 items-center gap-2 font-normal leading-snug touch:min-h-11"
                  >
                    <RadioGroupItem value={id} />
                    <span className="min-w-0 break-words">{label}</span>
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
          )
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="visitReason">
              {appointment ? 'Anything to add for the nurse' : 'Reason for visit'}
            </Label>
            <Input
              id="visitReason"
              value={reason}
              autoComplete="off"
              placeholder={appointment ? undefined : 'Fever for three days'}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="visitPriority">Priority</Label>
            <Select
              value={withIsolation(priority ?? appointment?.priority ?? 'normal', isolation)}
              onValueChange={(value) => setPriority(value as PriorityLevel)}
            >
              <SelectTrigger id="visitPriority">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITIES.map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {problem && (
          <Alert variant="destructive">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>Check-in did not finish</AlertTitle>
            <AlertDescription>{problem} What you entered is still here.</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" className="sm:mr-auto" onClick={onBack}>
            Not this person
          </Button>
          <Button type="submit" loading={isSaving} disabled={isSaving || isListMissing}>
            {problem ? 'Try again' : 'Check in'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
