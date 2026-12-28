import { useState, type ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { useDischargeActions, type Discharge } from '@/modules/discharge-pipeline';
import { isReason, MIN_REASON, useStep } from './useStep';

export interface StepProps {
  discharge: Discharge;
  onDone: () => void;
}

export const NotSaved = ({ error }: { error: Error | null }) =>
  error && (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertTitle>Not saved</AlertTitle>
      <AlertDescription>{error.message}</AlertDescription>
    </Alert>
  );

/** Whose discharge this is. The first thing in every discharge dialog, so focus starts here. */
export function DischargePatient({
  discharge,
  facts = [],
}: {
  discharge: Discharge;
  /** Extra facts for this step, such as the diagnosis or the insurer. */
  facts?: { label: string; value: ReactNode }[];
}) {
  const { patient } = discharge;
  return (
    <div tabIndex={-1} data-autofocus="true" className="space-y-3 rounded-xl bg-muted p-4">
      <div>
        <p className="break-words text-lg font-semibold">
          {patient ? fullName(patient) : 'Patient name not available'}
        </p>
        {patient && (
          <p className="text-sm text-muted-foreground">
            <span className="identifier">{patient.mrn}</span>,{' '}
            {ageAndSex(patient.date_of_birth, patient.gender)}
          </p>
        )}
      </div>
      {facts.length > 0 && (
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt className="text-muted-foreground">{fact.label}</dt>
              <dd className="break-words font-medium">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

interface ReasonFieldProps {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  hint: string;
  /** Set after a try to save, so that an empty field is not called wrong before anyone typed. */
  showError?: boolean;
}

export function ReasonField({
  id,
  label,
  value,
  onValueChange,
  hint,
  showError,
}: ReasonFieldProps) {
  const wrong = showError && !isReason(value);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        rows={3}
        aria-required="true"
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? `${id}-error ${id}-hint` : `${id}-hint`}
      />
      {wrong && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          Write at least {MIN_REASON} characters.
        </p>
      )}
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {hint}
      </p>
    </div>
  );
}

/** A tick box with its whole line as the target. */
export function Tick({
  id,
  checked,
  onCheckedChange,
  label,
  detail,
  error,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  detail?: string;
  error?: string;
}) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-sm">
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(next) => onCheckedChange(next === true)}
        className="mt-0.5"
        aria-invalid={!!error || undefined}
      />
      <span className="min-w-0">
        <span className="block font-medium">{label}</span>
        {detail && <span className="block text-muted-foreground">{detail}</span>}
        {error && <span className="block text-destructive">{error}</span>}
      </span>
    </label>
  );
}

/** The other way out of a clearance: someone before you has to change something first. */
export function SendBack({
  discharge,
  onDone,
  onBack,
  hint,
}: StepProps & { onBack: () => void; hint: string }) {
  const { sendBack, isPending } = useDischargeActions();
  const { error, run } = useStep(onDone);
  // Billing can hand it back to pharmacy, but only when pharmacy has already cleared it.
  const canChoosePharmacy = discharge.status === 'staging' && discharge.pharmacy_cleared;
  const [to, setTo] = useState<'doctor' | 'pharmacist' | ''>(canChoosePharmacy ? '' : 'doctor');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);

  const submit = () => {
    setTried(true);
    if (!to || !isReason(reason)) return;
    void run(
      () => sendBack(discharge.id, to, reason.trim()),
      to === 'doctor' ? 'Discharge sent back to the doctor' : 'Discharge sent back to pharmacy'
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Send this discharge back</DialogTitle>
        <DialogDescription>
          {to === 'pharmacist'
            ? 'Pharmacy has to clear the medicines again.'
            : 'The doctor has to sign again, and pharmacy and billing have to clear it again.'}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-6">
        <DischargePatient discharge={discharge} />
        {canChoosePharmacy && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Who has to change something?</legend>
            <RadioGroup value={to} onValueChange={(next) => setTo(next as typeof to)}>
              {[
                { value: 'pharmacist', label: 'Pharmacy' },
                { value: 'doctor', label: 'The doctor' },
              ].map((option) => (
                <label
                  key={option.value}
                  htmlFor={`send-back-${option.value}`}
                  className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
                >
                  <RadioGroupItem id={`send-back-${option.value}`} value={option.value} />
                  {option.label}
                </label>
              ))}
            </RadioGroup>
            {tried && !to && <p className="text-sm text-destructive">Choose one.</p>}
          </fieldset>
        )}
        <ReasonField
          id="send-back-reason"
          label="What has to change?"
          value={reason}
          onValueChange={setReason}
          hint={hint}
          showError={tried}
        />
        <NotSaved error={error} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onBack} disabled={isPending}>
          Go back
        </Button>
        <Button type="button" onClick={submit} loading={isPending}>
          Send back
        </Button>
      </DialogFooter>
    </>
  );
}
