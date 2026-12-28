import { useState } from 'react';
import { Link } from 'react-router-dom';

import { DataError } from '@/components/common/DataStatus';
import { formatDay } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { plainDirections } from '@/lib/clinical/plainDirections';
import {
  useDischargeActions,
  usePatientMedicines,
  type PatientMedicine,
} from '@/modules/discharge-pipeline';
import { medicationsFromRecord } from '@/modules/order-safety';
import { DischargePatient, NotSaved, SendBack, Tick, type StepProps } from './DischargeDialogParts';
import { useStep } from './useStep';

type Decision = 'takes_home' | 'buys_outside' | 'stops';
const DECISIONS: { value: Decision; label: string }[] = [
  { value: 'takes_home', label: 'Takes home' },
  { value: 'buys_outside', label: 'Buys outside' },
  { value: 'stops', label: 'Stops' },
];

/** What is wrong with this answer, or nothing. No answer is ever filled in for the pharmacist. */
function problemWith(medicine: PatientMedicine, decision: Decision | undefined) {
  if (!decision) return 'Choose what happens with this medicine.';
  if (decision === 'takes_home' && !medicine.isDispensed) {
    return 'Not dispensed yet. Dispense it first, or choose another answer.';
  }
  return null;
}

/** Pharmacy clears a discharge: every medicine this patient was prescribed here gets an answer. */
export function ClearMedicines({
  discharge,
  onDone,
  onCancel,
}: StepProps & { onCancel: () => void }) {
  const { clear, isPending } = useDischargeActions();
  const { error, run } = useStep(onDone);
  const medicines = usePatientMedicines(discharge.patient_id);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [noneNeeded, setNoneNeeded] = useState(false);
  const [notes, setNotes] = useState('');
  const [tried, setTried] = useState(false);
  const [isSendingBack, setIsSendingBack] = useState(false);

  if (isSendingBack) {
    return (
      <SendBack
        discharge={discharge}
        onDone={onDone}
        onBack={() => setIsSendingBack(false)}
        hint="Name the medicine and the problem, so that the doctor can change it at once."
      />
    );
  }

  const allergies = discharge.patient?.allergies;
  const tookBefore = medicationsFromRecord(discharge.patient?.current_medications).map(
    (medicine) => medicine.drugName
  );
  const list = medicines.data ?? [];
  const isComplete =
    medicines.isSuccess &&
    (list.length === 0
      ? noneNeeded
      : list.every((medicine) => !problemWith(medicine, decisions[medicine.itemId])));

  const submit = () => {
    setTried(true);
    if (!isComplete) return;
    void run(
      () =>
        clear(discharge.id, {
          medicines: list.map((medicine) => ({
            itemId: medicine.itemId,
            prescriptionId: medicine.prescriptionId,
            name: medicine.name,
            dosage: medicine.dosage,
            decision: decisions[medicine.itemId],
          })),
          noneNeeded: list.length === 0,
          notes: notes.trim() || null,
        }),
      'Medicines cleared'
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Clear the medicines</DialogTitle>
        <DialogDescription>
          Prescriptions of the last 90 days. Say for each medicine what happens when the patient
          leaves.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-6">
        <DischargePatient
          discharge={discharge}
          facts={[
            {
              label: 'Allergies',
              value: allergies?.length ? (
                <span className="text-destructive">{allergies.join(', ')}</span>
              ) : (
                'None on record. Ask the patient.'
              ),
            },
            {
              label: 'Took before this visit',
              value: tookBefore.join(', ') || 'None on record. Ask the patient.',
            },
            { label: 'Diagnosis', value: discharge.clinical_notes?.diagnosis || 'Not written' },
            { label: 'Going to', value: discharge.clinical_notes?.goingTo || 'Not written' },
          ]}
        />

        {medicines.isError ? (
          <DataError
            resource="this patient's prescriptions"
            onRetry={() => void medicines.refetch()}
          />
        ) : medicines.isLoading ? (
          <div role="status" aria-label="Loading prescriptions" className="space-y-2">
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
          </div>
        ) : list.length === 0 ? (
          <div className="rounded-xl border p-4">
            <p className="text-sm font-medium">
              No prescriptions for this patient in the last 90 days.
            </p>
            <Tick
              id="discharge-no-medicines"
              checked={noneNeeded}
              onCheckedChange={setNoneNeeded}
              label="I checked with the doctor: the patient leaves without medicines"
              error={tried && !noneNeeded ? 'Needed before you can clear this.' : undefined}
            />
          </div>
        ) : (
          <ul aria-label="Medicines" className="divide-y rounded-xl border">
            {list.map((medicine) => {
              const decision = decisions[medicine.itemId];
              const problem = problemWith(medicine, decision);
              return (
                <li
                  key={medicine.itemId}
                  className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4"
                >
                  <div className="min-w-0 flex-1 basis-56 text-sm">
                    <p className="break-words font-semibold">{medicine.name}</p>
                    <p className="break-words">{plainDirections(medicine)}</p>
                    <p className="text-muted-foreground">
                      Prescribed {formatDay(medicine.prescribedAt)},{' '}
                      {medicine.isDispensed ? 'dispensed' : 'not dispensed yet'}
                    </p>
                    {problem && (tried || decision) && (
                      <p className="text-destructive">{problem}</p>
                    )}
                  </div>
                  <SegmentedControl
                    label={`${medicine.name}: what happens when the patient leaves`}
                    value={decision ?? ''}
                    onValueChange={(next) =>
                      setDecisions((current) => ({
                        ...current,
                        [medicine.itemId]: next as Decision,
                      }))
                    }
                    options={DECISIONS}
                    // On the narrowest phones the third answer goes below, not out of sight.
                    className="flex-wrap"
                  />
                </li>
              );
            })}
          </ul>
        )}
        {list.some((medicine) => !medicine.isDispensed) && (
          <p className="text-sm">
            <Link to="/pharmacy" className="font-medium text-primary underline underline-offset-4">
              Open the pharmacy to dispense
            </Link>
          </p>
        )}

        <div className="space-y-2">
          <Label htmlFor="discharge-pharmacy-notes">Note for the nurse (optional)</Label>
          <Textarea
            id="discharge-pharmacy-notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
        <NotSaved error={error} />
      </div>
      <DialogFooter className="sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setIsSendingBack(true)}
          disabled={isPending}
        >
          Send back to the doctor
        </Button>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={submit}
            loading={isPending}
            disabled={!medicines.isSuccess}
          >
            Clear the medicines
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
