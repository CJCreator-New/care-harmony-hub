import { useState } from 'react';

import { Field } from '@/components/inventory/Field';
import { fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useDischargeActions } from '@/modules/discharge-pipeline';
import { DischargePatient, NotSaved, SendBack, Tick, type StepProps } from './DischargeDialogParts';
import { useStep } from './useStep';

const CHECKS = [
  {
    id: 'linesOut',
    label: 'No cannula or line is left in',
    detail: 'The sites are dry and dressed.',
  },
  {
    id: 'drainsSafe',
    label: 'Catheters and drains are out',
    detail: 'Or the patient or carer showed that they can look after them at home.',
  },
  {
    id: 'stableNow',
    label: 'The patient is stable now',
    detail: 'Vital signs just taken are within the limits the doctor set.',
  },
  {
    id: 'instructionsUnderstood',
    label: 'The patient or carer repeated the instructions back',
    detail: 'Medicines, food, wound care, and when to come back at once.',
  },
  {
    id: 'papersGiven',
    label: 'The papers are in their hand',
    detail: 'Summary, prescriptions and the follow-up visit.',
  },
  {
    id: 'waySafe',
    label: 'The way home is arranged',
    detail: 'Someone goes with them, or transport is waiting.',
  },
] as const;

/** Above this score a patient needs closer monitoring, not a way home. */
const MAX_NEWS2 = 4;

/** The nurse does the last checks at the bedside and lets the patient go. Nothing is ticked in advance. */
export function ReleasePatient({
  discharge,
  onDone,
  onCancel,
}: StepProps & { onCancel: () => void }) {
  const { clear, isPending } = useDischargeActions();
  const { error, run } = useStep(onDone);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [news2, setNews2] = useState('');
  const [notes, setNotes] = useState('');
  const [tried, setTried] = useState(false);
  const [isSendingBack, setIsSendingBack] = useState(false);

  if (isSendingBack) {
    return (
      <SendBack
        discharge={discharge}
        onDone={onDone}
        onBack={() => setIsSendingBack(false)}
        hint="Write what you found, with the readings. If the patient is unwell, call the doctor now as well."
      />
    );
  }

  const name = discharge.patient ? fullName(discharge.patient) : 'the patient';
  const score = /^\d{1,2}$/.test(news2.trim()) ? Number(news2) : null;
  const isTooHigh = score !== null && score > MAX_NEWS2;
  const scoreError = isTooHigh
    ? `Above ${MAX_NEWS2} the patient should not leave. Send the discharge back to the doctor.`
    : tried && score === null
      ? 'Write the score, 0 to 20.'
      : undefined;
  const left = CHECKS.filter((check) => !ticked[check.id]).length;

  const submit = () => {
    setTried(true);
    if (left > 0 || score === null || isTooHigh) return;
    void run(
      () =>
        clear(discharge.id, {
          checks: CHECKS.map((check) => check.label),
          news2: score,
          notes: notes.trim() || null,
        }),
      `${name} is released`
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Release {name}</DialogTitle>
        <DialogDescription>
          The doctor, pharmacy and billing have cleared this discharge. Check these at the bedside.
          A release cannot be undone.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-6">
        <DischargePatient
          discharge={discharge}
          facts={[
            { label: 'Diagnosis', value: discharge.clinical_notes?.diagnosis || 'Not written' },
            { label: 'Going to', value: discharge.clinical_notes?.goingTo || 'Not written' },
          ]}
        />
        <fieldset>
          <legend className="sr-only">Before the patient leaves</legend>
          <ul className="divide-y rounded-xl border">
            {CHECKS.map((check) => (
              <li key={check.id} className="px-4 py-2">
                <Tick
                  id={`release-${check.id}`}
                  checked={!!ticked[check.id]}
                  onCheckedChange={(next) =>
                    setTicked((current) => ({ ...current, [check.id]: next }))
                  }
                  label={check.label}
                  detail={check.detail}
                  error={tried && !ticked[check.id] ? 'Not checked yet.' : undefined}
                />
              </li>
            ))}
          </ul>
        </fieldset>
        <Field id="release-news2" label="NEWS2 score now" error={scoreError}>
          <Input
            id="release-news2"
            inputMode="numeric"
            autoComplete="off"
            value={news2}
            onChange={(event) => setNews2(event.target.value)}
            className="h-12 w-28 text-lg font-semibold tabular-nums"
            aria-required="true"
            aria-invalid={!!scoreError || undefined}
            aria-describedby="release-news2-error"
          />
        </Field>
        <Field id="release-notes" label="Notes (optional)">
          <Textarea
            id="release-notes"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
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
          <Button type="button" onClick={submit} loading={isPending} disabled={isTooHigh}>
            Release the patient
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
