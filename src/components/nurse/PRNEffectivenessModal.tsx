import { useRef, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { fullName } from '@/components/patients/patientFormat';
import {
  doseProblem,
  useRecordDose,
  type Administration,
  type DoseOrder,
} from '@/hooks/useMedicationAdministration';
import { DoseSummary } from './DoseSummary';
import { OUTCOMES, type Outcome } from './doseEntry';
import { useKeptWhileClosing } from './useKeptWhileClosing';

export interface DoseToReassess {
  order: DoseOrder;
  dose: Administration;
}

/** How an as-needed dose worked. Saved as a record of its own, next to the dose. */
export function PRNEffectivenessModal({
  target,
  onClose,
}: {
  target: DoseToReassess | null;
  onClose: () => void;
}) {
  const shown = useKeptWhileClosing(target, !!target);
  const hasInput = useRef(false);

  return (
    <Dialog open={!!target} onOpenChange={(open) => !open && onClose()}>
      <DialogContent onInteractOutside={(event) => hasInput.current && event.preventDefault()}>
        {shown && (
          <ReassessForm
            key={shown.dose.id}
            {...shown}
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

function ReassessForm({
  order,
  dose,
  onInput,
  onClose,
}: DoseToReassess & { onInput: (typed: boolean) => void; onClose: () => void }) {
  const recordDose = useRecordDose();
  const [recordId] = useState(() => crypto.randomUUID());
  const [score, setScore] = useState('');
  const [outcome, setOutcome] = useState<Outcome | ''>('');
  const [remarks, setRemarks] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const givenAt = format(new Date(dose.administered_at), 'd MMM, HH:mm');

  const save = async () => {
    if (!outcome) return;
    setProblem(null);
    try {
      await recordDose.mutateAsync({
        id: recordId,
        order,
        status: 'reassessed',
        route: dose.route,
        notes: [
          `After the dose given ${givenAt}: ${score.trim()}.`,
          `${OUTCOMES[outcome]}.`,
          remarks.trim(),
        ]
          .filter(Boolean)
          .join(' '),
      });
    } catch (error) {
      setProblem(doseProblem(error));
      return;
    }
    toast.success(`Reassessment saved for ${fullName(order.patient)}`, {
      description:
        outcome === 'adverse_reaction' ? 'No notice was sent. Call the doctor.' : undefined,
    });
    onInput(false);
    onClose();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Reassess PRN dose</DialogTitle>
        <DialogDescription>Record how the patient responded to the dose.</DialogDescription>
      </DialogHeader>

      <DoseSummary
        patient={order.patient}
        medicationName={dose.medication_name}
        dosage={dose.dosage}
      >
        <p className="break-words text-sm">
          Given {givenAt}. {dose.notes}
        </p>
      </DoseSummary>

      <div className="space-y-2">
        <Label htmlFor="post-score">Symptom score now *</Label>
        <Input
          id="post-score"
          value={score}
          onChange={(event) => {
            setScore(event.target.value);
            onInput(true);
          }}
          aria-required="true"
          aria-describedby="post-score-hint"
        />
        <p id="post-score-hint" className="text-sm text-muted-foreground">
          For example: pain 2/10 (mild), nausea resolved, temp 37.1 °C.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="prn-outcome">Response *</Label>
        <Select
          value={outcome}
          onValueChange={(next) => {
            setOutcome(next as Outcome);
            onInput(true);
          }}
        >
          <SelectTrigger id="prn-outcome" aria-required="true">
            <SelectValue placeholder="Choose the response" />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(OUTCOMES).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {outcome === 'adverse_reaction' && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription className="font-semibold">
            Call the doctor now. This form does not send a notice.
          </AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="outcome-notes">Remarks (optional)</Label>
        <Textarea
          id="outcome-notes"
          value={remarks}
          onChange={(event) => {
            setRemarks(event.target.value);
            onInput(true);
          }}
          rows={2}
          maxLength={1000}
        />
      </div>

      {problem && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={recordDose.isPending}>
          Cancel
        </Button>
        <Button
          onClick={() => void save()}
          loading={recordDose.isPending}
          disabled={!score.trim() || !outcome}
        >
          Save reassessment
        </Button>
      </DialogFooter>
    </>
  );
}
