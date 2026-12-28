import { useRef, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { toast } from 'sonner';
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
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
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
  useTellPrescriber,
  type DoseOrder,
} from '@/hooks/useMedicationAdministration';
import { WITHHOLDING_REASONS } from '@/lib/clinical/medicationAdministrationRules';
import { DoseSummary } from './DoseSummary';
import { useKeptWhileClosing } from './useKeptWhileClosing';

const REFUSED = 'patient_refused';

/** Records a dose that was not given, and tells the doctor who prescribed it. */
export function DoseWithholdingModal({
  order,
  onClose,
}: {
  order: DoseOrder | null;
  onClose: () => void;
}) {
  const shown = useKeptWhileClosing(order, !!order);
  const hasInput = useRef(false);

  return (
    <Dialog open={!!order} onOpenChange={(open) => !open && onClose()}>
      <DialogContent onInteractOutside={(event) => hasInput.current && event.preventDefault()}>
        {shown && (
          <HoldDoseForm
            key={shown.itemId}
            order={shown}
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

function HoldDoseForm({
  order,
  onInput,
  onClose,
}: {
  order: DoseOrder;
  onInput: (typed: boolean) => void;
  onClose: () => void;
}) {
  const recordDose = useRecordDose();
  const tellPrescriber = useTellPrescriber();
  const [recordId] = useState(() => crypto.randomUUID());
  const [status, setStatus] = useState<'held' | 'refused'>('held');
  const [reasonCode, setReasonCode] = useState('');
  const [details, setDetails] = useState('');
  const [wantsDoctor, setWantsDoctor] = useState(!!order.prescriber);
  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isNotTold, setIsNotTold] = useState(false);

  const name = fullName(order.patient);
  const doctor = order.prescriber?.name;
  const what = `${order.medicationName} for ${name}`;
  const reason =
    status === 'refused'
      ? WITHHOLDING_REASONS.find((one) => one.code === REFUSED)
      : WITHHOLDING_REASONS.find((one) => one.code === reasonCode);
  const stillNeeded = [!reason && 'the reason', details.trim().length < 5 && 'what you saw'].filter(
    Boolean
  );

  const save = async () => {
    if (!reason) return;
    setIsSaving(true);
    setProblem(null);
    const notes = `${reason.label}. ${details.trim()}`;
    try {
      await recordDose.mutateAsync({ id: recordId, order, status, notes });
    } catch (error) {
      setProblem(doseProblem(error));
      setIsSaving(false);
      return;
    }
    onInput(false);
    const isTold = wantsDoctor && (await tellPrescriber(order, status, notes));
    setIsSaving(false);
    if (wantsDoctor && !isTold) {
      setIsNotTold(true);
      return;
    }
    toast.success(`Recorded as ${status}: ${what}`, {
      description: isTold ? `${doctor} has a notice.` : undefined,
    });
    onClose();
  };

  if (isNotTold)
    return (
      <>
        <DialogHeader>
          <DialogTitle>The dose is recorded as {status}</DialogTitle>
          <DialogDescription>{what}</DialogDescription>
        </DialogHeader>
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription className="text-base font-semibold">
            {doctor ?? 'The doctor'} was not told. Call the doctor.
          </AlertDescription>
        </Alert>
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </>
    );

  return (
    <>
      <DialogHeader>
        <DialogTitle>Record a dose not given</DialogTitle>
        <DialogDescription>
          Say why the dose was held or refused, so that the doctor can act on it.
        </DialogDescription>
      </DialogHeader>

      <DoseSummary
        patient={order.patient}
        medicationName={order.medicationName}
        dosage={order.dosage}
        frequency={order.frequency}
        instructions={order.instructions}
      />

      <div className="space-y-2">
        <p className="text-sm font-medium">What happened *</p>
        <SegmentedControl
          label="What happened"
          value={status}
          onValueChange={setStatus}
          options={[
            { value: 'held', label: 'Held by staff' },
            { value: 'refused', label: 'Patient refused' },
          ]}
        />
      </div>

      {status === 'held' && (
        <div className="space-y-2">
          <Label htmlFor="hold-reason">Reason *</Label>
          <Select
            value={reasonCode}
            onValueChange={(next) => {
              setReasonCode(next);
              onInput(true);
            }}
          >
            <SelectTrigger
              id="hold-reason"
              aria-required="true"
              className="h-auto min-h-9 text-left touch:min-h-11 [&>span]:line-clamp-none [&>span]:whitespace-normal"
            >
              <SelectValue placeholder="Choose the reason" />
            </SelectTrigger>
            <SelectContent>
              {WITHHOLDING_REASONS.filter((one) => one.code !== REFUSED).map((one) => (
                <SelectItem key={one.code} value={one.code}>
                  {one.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="hold-details">What you saw *</Label>
        <Textarea
          id="hold-details"
          value={details}
          onChange={(event) => {
            setDetails(event.target.value);
            onInput(true);
          }}
          rows={3}
          maxLength={1000}
          aria-required="true"
          aria-describedby="hold-details-hint"
        />
        <p id="hold-details-hint" className="text-sm text-muted-foreground">
          At least 5 characters. For example: SBP was 84/52 mmHg before the lisinopril dose, no
          symptoms.
        </p>
      </div>

      {doctor ? (
        <label
          htmlFor="hold-tell-doctor"
          className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
        >
          <Checkbox
            id="hold-tell-doctor"
            checked={wantsDoctor}
            onCheckedChange={(checked) => setWantsDoctor(checked === true)}
          />
          Send {doctor} a notice
        </label>
      ) : (
        <p className="text-sm">
          The app does not know who prescribed this, so it cannot send a notice. Tell the doctor
          yourself.
        </p>
      )}

      {problem && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      {stillNeeded.length > 0 && (
        <p id="hold-still-needed" className="text-sm font-medium">
          Still needed: {stillNeeded.join(', ')}.
        </p>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button
          onClick={() => void save()}
          loading={isSaving}
          disabled={stillNeeded.length > 0}
          aria-describedby={stillNeeded.length > 0 ? 'hold-still-needed' : undefined}
        >
          Record as {status}
        </Button>
      </DialogFooter>
    </>
  );
}
