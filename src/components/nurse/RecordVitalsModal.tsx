import { useRef, useState } from 'react';
import { ChevronRight, CircleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useActiveQueue } from '@/hooks/useQueue';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { useSaveVitals, useTellDoctorCritical } from '@/hooks/useNurseVitals';
import { PatientSearch } from '@/components/patients/PatientSearch';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { Textarea } from '@/components/ui/textarea';
import { AllergyLine } from './AllergyLine';
import { DoctorNotice, type CriticalNoticeResult } from './DoctorNotice';
import { focusFirstInvalid } from './focusFirstInvalid';
import { useKeptWhileClosing } from './useKeptWhileClosing';
import { VitalsFields } from './VitalsFields';
import { assessVitals, EMPTY_VITALS, vitalSignsRow } from './vitalsEntry';

export interface VitalsPatient {
  /** The patient id. Offline it can be the MRN, which is looked up when the vitals are sent. */
  id: string;
  first_name: string;
  last_name: string;
  mrn: string;
  date_of_birth?: string | null;
  gender?: string | null;
  allergies?: string[] | null;
}

interface RecordVitalsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The row that was pressed. Without one, the nurse chooses first. */
  patient: VitalsPatient | null;
  consultationId?: string;
  onComplete?: () => void;
}

/** The one form for vital signs: any screen, any size, with or without a connection. */
export function RecordVitalsModal({
  open,
  onOpenChange,
  patient,
  consultationId,
  onComplete,
}: RecordVitalsModalProps) {
  const hasInput = useRef(false);
  const shown = useKeptWhileClosing(patient, open);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-2xl"
        // A stray tap beside the form must not throw away readings.
        onInteractOutside={(event) => hasInput.current && event.preventDefault()}
      >
        <RecordVitalsForm
          key={shown?.id ?? 'choose'}
          patient={shown}
          consultationId={consultationId}
          onInput={(typed) => {
            hasInput.current = typed;
          }}
          onDone={() => {
            onComplete?.();
            onOpenChange(false);
          }}
          onCancel={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function RecordVitalsForm({
  patient: given,
  consultationId,
  onInput,
  onDone,
  onCancel,
}: {
  patient: VitalsPatient | null;
  consultationId?: string;
  onInput: (typed: boolean) => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { profile, hospital } = useAuth();
  const { data: queue } = useActiveQueue();
  const { isOnline } = useOfflineSync();
  const saveVitals = useSaveVitals();
  const tellDoctor = useTellDoctorCritical();

  const [patient, setPatient] = useState(given);
  const [entry, setEntry] = useState(EMPTY_VITALS);
  const [note, setNote] = useState('');
  const [wantsDoctor, setWantsDoctor] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<CriticalNoticeResult | null>(null);
  const [isDone, setIsDone] = useState(false);
  /** The same reading keeps its id, so that saving again after a failure cannot double it. */
  const [readingId, setReadingId] = useState(() => crypto.randomUUID());

  const queueEntry = queue?.find((one) => one.patient_id === patient?.id);
  const dateOfBirth = patient?.date_of_birth ?? queueEntry?.patient?.date_of_birth;
  const allergies = patient?.allergies ?? queueEntry?.patient?.allergies;
  const assessment = assessVitals(entry, dateOfBirth);
  const name = patient ? fullName(patient) || patient.mrn : '';

  if (!patient)
    return (
      <>
        <DialogHeader>
          <DialogTitle>Record vitals</DialogTitle>
          <DialogDescription>Choose the patient first.</DialogDescription>
        </DialogHeader>
        <ChoosePatient
          isOnline={isOnline}
          waiting={(queue ?? []).flatMap((one) => (one.patient ? [one.patient] : []))}
          onChoose={setPatient}
        />
      </>
    );

  const change = (next: typeof entry) => {
    setEntry(next);
    setReadingId(crypto.randomUUID());
    setProblem(null);
    setNotice(null);
    onInput(true);
  };

  const reasons = [
    ...assessment.critical,
    ...(wantsDoctor ? [note.trim() || 'The nurse asks you to see this patient'] : []),
  ];

  const save = async () => {
    setShowErrors(true);
    if (!assessment.hasReading) {
      setProblem('Enter at least one reading.');
      return;
    }
    if (!assessment.isValid) {
      setProblem('Correct the marked readings. Nothing is saved yet.');
      focusFirstInvalid();
      return;
    }
    if (!profile?.id || !hospital?.id) {
      setProblem('Your profile has not loaded, so nothing is saved. Sign in again.');
      return;
    }

    setIsSaving(true);
    setProblem(null);
    const row = vitalSignsRow(entry, assessment, {
      id: readingId,
      patientId: patient.id,
      hospitalId: hospital.id,
      recordedBy: profile.id,
      consultationId,
      note,
    });
    // Side by side: a slow or failed save must not hold up the notice.
    const [outcome, sent] = await Promise.all([
      saveVitals(row, name).catch(() => null),
      reasons.length > 0 && !notice?.told
        ? tellDoctor({
            patientId: patient.id,
            patientName: name,
            vitalSignsId: readingId,
            reasons,
            doctorId: queueEntry?.assigned_to,
          })
        : (notice ?? { told: 0 }),
    ]);
    setIsSaving(false);
    if (reasons.length > 0) setNotice({ ...sent, reasons });

    if (!outcome) {
      setProblem('Not saved. Your readings are still here: try again.');
      return;
    }
    onInput(false);
    if (outcome === 'saved') toast.success(`Vitals saved for ${name}`);
    else
      toast.warning(`Vitals for ${name} are on this device only`, {
        description: 'They are sent when the connection returns. The doctor cannot see them yet.',
      });
    if (reasons.length === 0) onDone();
    else setIsDone(true);
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{isDone ? 'Vitals recorded' : 'Record vitals'}</DialogTitle>
        <DialogDescription>
          <span className="font-semibold text-foreground">{name}</span>
          {[ageAndSex(dateOfBirth, patient.gender ?? queueEntry?.patient?.gender)]
            .filter(Boolean)
            .map((fact) => `, ${fact}`)}
          {patient.mrn !== name && (
            <>
              , <span className="identifier text-foreground">{patient.mrn}</span>
            </>
          )}
        </DialogDescription>
        <AllergyLine allergies={allergies} />
      </DialogHeader>

      {notice && <DoctorNotice {...notice} />}

      {isDone ? (
        <DialogFooter>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      ) : (
        <>
          <VitalsFields
            idPrefix="vitals"
            value={entry}
            onChange={change}
            assessment={assessment}
            showErrors={showErrors}
          />

          <div className="space-y-2">
            <Label htmlFor="vitals-note">Note (optional)</Label>
            <Textarea
              id="vitals-note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                onInput(true);
              }}
              placeholder="For example: standing BP, restless, family with patient"
              rows={2}
              maxLength={2000}
            />
          </div>

          {assessment.critical.length === 0 && (
            <label
              htmlFor="vitals-tell-doctor"
              className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
            >
              <Checkbox
                id="vitals-tell-doctor"
                checked={wantsDoctor}
                onCheckedChange={(checked) => setWantsDoctor(checked === true)}
              />
              I am worried about this patient: tell the doctor now
            </label>
          )}

          {!isOnline && (
            <Alert variant="warning">
              <CircleAlert />
              <AlertDescription>
                You are offline. Vitals stay on this device and are sent when the connection
                returns. No notice can be sent: call the doctor if it is urgent.
              </AlertDescription>
            </Alert>
          )}
          {problem && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button onClick={() => void save()} loading={isSaving}>
              Save vitals
            </Button>
          </DialogFooter>
        </>
      )}
    </>
  );
}

function ChoosePatient({
  isOnline,
  waiting,
  onChoose,
}: {
  isOnline: boolean;
  waiting: VitalsPatient[];
  onChoose: (patient: VitalsPatient) => void;
}) {
  const [term, setTerm] = useState('');
  const patients = [...new Map(waiting.map((one) => [one.id, one])).values()];

  return (
    <div className="space-y-4">
      {isOnline ? (
        <PatientSearch
          term={term}
          onTermChange={setTerm}
          onChoose={onChoose}
          hint="Type two letters of the name, the MRN or the phone number, or choose from the queue."
        />
      ) : (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const mrn = term.trim();
            if (mrn) onChoose({ id: mrn, mrn, first_name: '', last_name: '' });
          }}
        >
          <Label htmlFor="vitals-mrn">MRN</Label>
          <div className="flex gap-2">
            <Input
              id="vitals-mrn"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="identifier"
              aria-describedby="vitals-mrn-note"
            />
            <Button type="submit" variant="outline" disabled={!term.trim()}>
              Use this MRN
            </Button>
          </div>
          <p id="vitals-mrn-note" className="text-sm text-muted-foreground">
            You are offline, so search does not work. Copy the MRN from the patient's card, or
            choose from the queue. It is checked when the vitals are sent.
          </p>
        </form>
      )}

      {patients.length > 0 && term.trim().length < 2 && (
        <section aria-labelledby="vitals-queue" className="space-y-2">
          <h3 id="vitals-queue" className="text-sm font-semibold">
            In the queue now
          </h3>
          <ul className="max-h-72 divide-y overflow-y-auto rounded-xl border bg-card">
            {patients.map((one) => (
              <li key={one.id}>
                <button
                  type="button"
                  onClick={() => onChoose(one)}
                  className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left transition-colors duration-press hover:bg-accent focus-visible:-outline-offset-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-medium">{fullName(one)}</span>
                    <span className="block text-sm text-muted-foreground">
                      <span className="identifier">{one.mrn}</span>
                      {ageAndSex(one.date_of_birth, one.gender) &&
                        `, ${ageAndSex(one.date_of_birth, one.gender)}`}
                    </span>
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
