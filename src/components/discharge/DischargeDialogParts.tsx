import type { ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { usePatient } from '@/lib/hooks/patients';

interface DischargePatientProps {
  patientId: string;
  /** Extra facts for this step, such as the diagnosis or the payer. */
  facts?: { label: string; value: ReactNode }[];
}

/** Whose discharge this is. The first thing in every discharge dialog, so focus starts here. */
export function DischargePatient({ patientId, facts = [] }: DischargePatientProps) {
  const { data: patient } = usePatient(patientId);
  return (
    <div
      tabIndex={-1}
      data-autofocus="true"
      className="space-y-3 rounded-xl bg-muted p-4 outline-none"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 break-words text-lg font-semibold">
          {patient
            ? `${patient.first_name} ${patient.last_name}`
            : `Patient ${patientId.slice(0, 8)}`}
        </p>
        <p className="text-sm">
          <span className="text-muted-foreground">MRN </span>
          <span className="identifier">{patient?.mrn || 'N/A'}</span>
        </p>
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
  example: string;
}

/** Required free text of at least five characters, with the rule and an example under it. */
export function ReasonField({ id, label, value, onValueChange, example }: ReasonFieldProps) {
  const tooShort = value.length > 0 && value.trim().length < 5;
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label} *</Label>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        rows={4}
        aria-required="true"
        aria-invalid={tooShort || undefined}
        aria-describedby={`${id}-note`}
      />
      <p id={`${id}-note`} className="text-sm text-muted-foreground">
        <span className={tooShort ? 'font-medium text-destructive' : undefined}>
          At least 5 characters.
        </span>{' '}
        For example: {example}
      </p>
    </div>
  );
}
