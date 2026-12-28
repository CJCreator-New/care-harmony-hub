import { useRef, useState } from 'react';
import { format } from 'date-fns';
import { CircleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { queueReason, type QueueEntry } from '@/hooks/useQueue';
import { PrepNotSavedError, useCompletePrep, useVitalsThisVisit } from '@/hooks/useNursePrep';
import { useSaveVitals, useTellDoctorCritical } from '@/hooks/useNurseVitals';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { RecordListField } from '@/components/patients/RecordListField';
import type { Tables } from '@/integrations/supabase/types';
import { usePatient } from '@/lib/hooks/patients';
import { medicationsFromRecord } from '@/modules/order-safety';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { AllergyLine } from './AllergyLine';
import { DoctorNotice, type CriticalNoticeResult } from './DoctorNotice';
import { focusFirstInvalid } from './focusFirstInvalid';
import { useKeptWhileClosing } from './useKeptWhileClosing';
import { VitalsFields } from './VitalsFields';
import { assessVitals, EMPTY_VITALS, vitalSignsRow } from './vitalsEntry';

interface PatientPrepModalProps {
  /** The visit to prepare. Null closes the dialog. */
  entry: QueueEntry | null;
  onClose: () => void;
}

/** The one preparation form: vitals, reason and allergies, then the patient is the doctor's. */
export function PatientPrepModal({ entry, onClose }: PatientPrepModalProps) {
  const hasInput = useRef(false);
  const shown = useKeptWhileClosing(entry, !!entry);

  return (
    <Dialog open={!!entry} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-2xl"
        // A stray tap beside the form must not throw away what was typed.
        onInteractOutside={(event) => hasInput.current && event.preventDefault()}
      >
        {shown && (
          <PrepForm
            key={shown.id}
            entry={shown}
            onInput={(typed) => {
              hasInput.current = typed;
            }}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** "Taken 10:12: BP 120/80, heart rate 72, SpO2 98%". Only what was measured. */
const vitalsSummary = (vitals: Tables<'vital_signs'>) =>
  [
    vitals.blood_pressure_systolic !== null &&
      `BP ${vitals.blood_pressure_systolic}/${vitals.blood_pressure_diastolic ?? '-'}`,
    vitals.heart_rate !== null && `heart rate ${vitals.heart_rate}`,
    vitals.oxygen_saturation !== null && `SpO2 ${vitals.oxygen_saturation}%`,
    vitals.temperature !== null && `${vitals.temperature} °C`,
    vitals.respiratory_rate !== null && `respiratory rate ${vitals.respiratory_rate}`,
  ]
    .filter(Boolean)
    .join(', ');

const hasVitalSign = (vitals: Tables<'vital_signs'> | null | undefined) =>
  !!vitals && vitalsSummary(vitals) !== '';

function PrepForm({
  entry,
  onInput,
  onClose,
}: {
  entry: QueueEntry;
  onInput: (typed: boolean) => void;
  onClose: () => void;
}) {
  const { profile, hospital } = useAuth();
  const { isOnline } = useOfflineSync();
  const completePrep = useCompletePrep();
  const saveVitals = useSaveVitals();
  const tellCritical = useTellDoctorCritical();
  const earlier = useVitalsThisVisit(entry);
  const record = usePatient(entry.patient_id);

  const [vitals, setVitals] = useState(EMPTY_VITALS);
  const [readingId, setReadingId] = useState(() => crypto.randomUUID());
  const [takeAgain, setTakeAgain] = useState(false);
  const [notTaken, setNotTaken] = useState(false);
  const [notTakenReason, setNotTakenReason] = useState('');
  const [complaint, setComplaint] = useState(
    () => queueReason(entry) || (entry.appointment?.reason_for_visit?.trim() ?? '')
  );
  const [newAllergies, setNewAllergies] = useState('');
  const [allergiesChecked, setAllergiesChecked] = useState(false);
  const [newMedicines, setNewMedicines] = useState('');
  const [medicinesChecked, setMedicinesChecked] = useState(false);
  const [note, setNote] = useState('');

  const [showErrors, setShowErrors] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<CriticalNoticeResult | null>(null);
  const [isDone, setIsDone] = useState(false);
  /** The patient is ready, but the allergies or medicines did not reach the record. */
  const [isRecordOld, setIsRecordOld] = useState(false);

  const { patient } = entry;
  const name = (patient && fullName(patient)) || 'this patient';
  const allergies = patient?.allergies?.filter(Boolean) ?? [];
  const medicinesOnRecord = medicationsFromRecord(record.data?.current_medications).map(
    (medicine) => medicine.drugName
  );
  const assessment = assessVitals(vitals, patient?.date_of_birth);

  const hasEarlier = hasVitalSign(earlier.data) && !takeAgain;
  const vitalsMissing = !hasEarlier && !notTaken && !assessment.hasVitalSign;
  const reasonMissing = notTaken && !hasEarlier && notTakenReason.trim().length < 3;
  const complaintMissing = !complaint.trim();

  const typed =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      onInput(true);
      setProblem(null);
    };

  const rowNow = () =>
    !hasEarlier && !notTaken && profile?.id && hospital?.id
      ? vitalSignsRow(vitals, assessment, {
          id: readingId,
          patientId: entry.patient_id,
          hospitalId: hospital.id,
          recordedBy: profile.id,
        })
      : null;

  const refuse = (message: string) => {
    setShowErrors(true);
    setProblem(message);
    focusFirstInvalid();
  };

  const finish = async () => {
    if (vitalsMissing) return refuse('Enter the vitals, or say why they were not taken.');
    if (!hasEarlier && !notTaken && !assessment.isValid)
      return refuse('Correct the marked readings. Nothing is saved yet.');
    if (reasonMissing) return refuse('Write why the vitals were not taken.');
    if (complaintMissing) return refuse('Write why the patient came today.');

    const row = rowNow();
    const reasons = row ? assessment.critical : [];
    setIsSaving(true);
    setProblem(null);

    // The critical notice goes first and does not depend on anything being saved.
    let told = notice?.told ?? 0;
    if (reasons.length > 0 && told === 0) {
      const sent = await tellCritical({
        patientId: entry.patient_id,
        patientName: name,
        vitalSignsId: readingId,
        reasons,
        doctorId: entry.assigned_to,
      });
      told = sent.told;
      setNotice({ ...sent, reasons });
    }

    try {
      const result = await completePrep({
        entry,
        patientName: name,
        vitals: row,
        hasVitals: hasEarlier || !!row,
        vitalsNotTaken: row || hasEarlier ? undefined : notTakenReason,
        complaint,
        newAllergies,
        allergiesChecked,
        newMedicines,
        medicinesChecked,
        note,
        tellDoctor: told === 0,
      });
      onInput(false);
      setIsRecordOld(!result.recordUpdated);
      // These two need an answer from the nurse, so the dialog stays until "Done".
      if (reasons.length > 0 || !result.recordUpdated) {
        setIsDone(true);
        return;
      }
      if (result.told > 0) toast.success(`${name} is ready. The doctor has a notice.`);
      else
        toast.warning(`${name} is ready and on the doctor's list`, {
          description: 'No notice was sent.',
        });
      onClose();
    } catch (error) {
      setProblem(
        error instanceof PrepNotSavedError
          ? error.message
          : 'Not saved. The patient is still to be prepared. Try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  /** Offline a patient cannot be marked ready, but the readings need not be written on paper. */
  const keepVitals = async () => {
    const row = rowNow();
    if (!row || !assessment.hasReading || !assessment.isValid)
      return refuse('Enter the vitals first.');
    if (assessment.critical.length > 0) setNotice({ told: 0, reasons: assessment.critical });
    try {
      await saveVitals(row, name);
      setProblem(
        'The vitals are on this device. The patient is still to be prepared: finish when the connection returns.'
      );
    } catch {
      setProblem('Not kept. Write the vitals down.');
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{isDone ? `${name} is ready for the doctor` : `Prepare ${name}`}</DialogTitle>
        <DialogDescription>
          Token #{entry.queue_number}
          {[ageAndSex(patient?.date_of_birth, patient?.gender)]
            .filter(Boolean)
            .map((f) => `, ${f}`)}
          , <span className="identifier text-foreground">{patient?.mrn}</span>
        </DialogDescription>
        <AllergyLine allergies={allergies} />
      </DialogHeader>

      {notice && <DoctorNotice {...notice} />}

      {isRecordOld && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription className="mb-0.5 text-base font-semibold">
            Not on the patient record:{' '}
            {[newAllergies.trim(), newMedicines.trim()].filter(Boolean).join('; ')}
          </AlertDescription>
          <AlertDescription>
            It is only in your note to the doctor. The check when a medicine is prescribed cannot
            see it. Add it to the record now, or tell the doctor.
          </AlertDescription>
        </Alert>
      )}

      {isDone ? (
        <DialogFooter>
          <Button variant={isRecordOld ? 'outline' : 'default'} onClick={onClose}>
            Done
          </Button>
          {isRecordOld && (
            <Button asChild>
              <Link to={`/patients/${entry.patient_id}?edit=allergies`}>Add it to the record</Link>
            </Button>
          )}
        </DialogFooter>
      ) : (
        <>
          <section aria-labelledby="prep-vitals" className="space-y-3">
            <h3 id="prep-vitals" className="text-base font-semibold">
              Vital signs
            </h3>
            {earlier.isLoading ? (
              <Skeleton
                role="status"
                aria-label="Looking for vitals taken today"
                className="h-20 w-full"
              />
            ) : hasEarlier && earlier.data ? (
              <div className="surface flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">
                    Taken at {format(new Date(earlier.data.recorded_at), 'HH:mm')} for this visit
                  </p>
                  <p>{vitalsSummary(earlier.data)}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setTakeAgain(true)}
                >
                  Take again
                </Button>
              </div>
            ) : (
              <>
                {earlier.isError && (
                  <p className="text-sm text-muted-foreground">
                    Could not check for vitals taken earlier today.
                  </p>
                )}
                {!notTaken && (
                  <VitalsFields
                    idPrefix="prep"
                    value={vitals}
                    onChange={typed((next: typeof vitals) => {
                      setVitals(next);
                      setReadingId(crypto.randomUUID());
                      setNotice(null);
                    })}
                    assessment={assessment}
                    showErrors={showErrors}
                  />
                )}
                <label
                  htmlFor="prep-not-taken"
                  className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
                >
                  <Checkbox
                    id="prep-not-taken"
                    checked={notTaken}
                    onCheckedChange={(checked) => typed(setNotTaken)(checked === true)}
                  />
                  Vitals could not be taken
                </label>
                {notTaken && (
                  <div className="space-y-2">
                    <Label htmlFor="prep-not-taken-reason">Why? *</Label>
                    <Input
                      id="prep-not-taken-reason"
                      value={notTakenReason}
                      onChange={(event) => typed(setNotTakenReason)(event.target.value)}
                      placeholder="For example: patient refused, sent straight to the doctor"
                      aria-required
                      aria-invalid={(showErrors && reasonMissing) || undefined}
                    />
                  </div>
                )}
              </>
            )}
          </section>

          <section aria-labelledby="prep-history" className="space-y-4 border-t pt-6">
            <h3 id="prep-history" className="text-base font-semibold">
              Reason and history
            </h3>
            <div className="space-y-2">
              <Label htmlFor="prep-complaint">Why did the patient come today? *</Label>
              <Textarea
                id="prep-complaint"
                value={complaint}
                onChange={(event) => typed(setComplaint)(event.target.value)}
                placeholder="In the patient's words, and since when"
                rows={2}
                aria-required
                aria-invalid={(showErrors && complaintMissing) || undefined}
              />
            </div>

            <RecordListField
              id="prep-allergies"
              label="New allergies"
              hint="Separate with commas. Write NKDA if there are none at all."
              value={newAllergies}
              onChange={typed(setNewAllergies)}
            >
              <Asked
                id="prep-allergies-checked"
                label={
                  allergies.length > 0
                    ? 'I asked: the allergies on record are right'
                    : 'I asked about allergies'
                }
                checked={allergiesChecked}
                onCheckedChange={typed(setAllergiesChecked)}
              />
            </RecordListField>
            <RecordListField
              id="prep-medicines"
              label="Medicines the patient takes now"
              note={
                record.isError
                  ? 'The medicines on record could not be loaded.'
                  : medicinesOnRecord.length > 0
                    ? `On record: ${medicinesOnRecord.join(', ')}`
                    : undefined
              }
              hint="Name and dose, separate with commas."
              value={newMedicines}
              onChange={typed(setNewMedicines)}
            >
              <Asked
                id="prep-medicines-checked"
                label={
                  medicinesOnRecord.length > 0
                    ? 'I asked: the medicines on record are right'
                    : 'I asked about medicines'
                }
                checked={medicinesChecked}
                onCheckedChange={typed(setMedicinesChecked)}
              />
            </RecordListField>

            <div className="space-y-2">
              <Label htmlFor="prep-note">Note for the doctor (optional)</Label>
              <Textarea
                id="prep-note"
                value={note}
                onChange={(event) => typed(setNote)(event.target.value)}
                rows={2}
              />
            </div>
          </section>

          {!isOnline && (
            <Alert variant="warning">
              <CircleAlert />
              <AlertDescription>
                You are offline. The vitals can stay on this device, but the patient can be marked
                ready only when the connection returns. If it is urgent, call the doctor.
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
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            {isOnline ? (
              <Button onClick={() => void finish()} loading={isSaving}>
                Mark ready for doctor
              </Button>
            ) : (
              <Button onClick={() => void keepVitals()}>Keep vitals on this device</Button>
            )}
          </DialogFooter>
        </>
      )}
    </>
  );
}

function Asked({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(next) => onCheckedChange(next === true)}
      />
      {label}
    </label>
  );
}
