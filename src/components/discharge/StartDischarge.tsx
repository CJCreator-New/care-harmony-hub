import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { Field } from '@/components/inventory/Field';
import { PatientFacts, PatientSearch } from '@/components/patients/PatientSearch';
import { formatDay, fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { Patient } from '@/lib/hooks/patients';
import {
  useDischargeActions,
  useOpenForDischarge,
  type DischargeOrder,
} from '@/modules/discharge-pipeline';
import { NotSaved, ReasonField, Tick } from './DischargeDialogParts';
import { isReason, useStep } from './useStep';

const GOING_TO = [
  'Home',
  'Home, with nursing care',
  'Another hospital',
  'Rehabilitation or care home',
  'Hospice',
];
const CONDITION = ['Recovered', 'Improved', 'Not improved'];

interface StartDischargeProps {
  patient: Patient | null;
  onPatientChange: (patient: Patient | null) => void;
  onDone: () => void;
  onCancel: () => void;
}

export function StartDischarge({
  patient,
  onPatientChange,
  onDone,
  onCancel,
}: StartDischargeProps) {
  const [term, setTerm] = useState('');
  return (
    <>
      <DialogHeader>
        <DialogTitle>Start a discharge</DialogTitle>
        <DialogDescription>
          Pharmacy and billing can start as soon as you sign. The nurse releases the patient last.
        </DialogDescription>
      </DialogHeader>
      {patient ? (
        <DischargeOrderForm
          key={patient.id}
          patient={patient}
          onChangePatient={() => onPatientChange(null)}
          onDone={onDone}
          onCancel={onCancel}
        />
      ) : (
        <PatientSearch term={term} onTermChange={setTerm} onChoose={onPatientChange} />
      )}
    </>
  );
}

function DischargeOrderForm({
  patient,
  onChangePatient,
  onDone,
  onCancel,
}: {
  patient: Patient;
  onChangePatient: () => void;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { start, leaveAgainstAdvice, isPending } = useDischargeActions();
  const { error, run } = useStep(onDone);
  const openWork = useOpenForDischarge(patient.id);

  const [order, setOrder] = useState<Required<DischargeOrder>>({
    diagnosis: '',
    goingTo: '',
    condition: '',
    followUpDate: '',
    followUpWith: '',
    instructions: '',
  });
  const set = (field: keyof DischargeOrder) => (value: string) =>
    setOrder((current) => ({ ...current, [field]: value }));

  const [againstAdvice, setAgainstAdvice] = useState(false);
  const [capacityChecked, setCapacityChecked] = useState(false);
  const [formSigned, setFormSigned] = useState(false);
  const [risks, setRisks] = useState('');
  const [tried, setTried] = useState(false);

  const missing = {
    diagnosis: !againstAdvice && !order.diagnosis?.trim(),
    goingTo: !againstAdvice && !order.goingTo,
    condition: !againstAdvice && !order.condition,
    capacity: againstAdvice && !capacityChecked,
    form: againstAdvice && !formSigned,
    risks: againstAdvice && !isReason(risks),
  };
  const errorFor = (field: keyof typeof missing, text: string) =>
    tried && missing[field] ? text : undefined;

  const submit = () => {
    setTried(true);
    const first = Object.entries(missing).find(([, isMissing]) => isMissing)?.[0];
    if (first) {
      document.getElementById(`discharge-${first}`)?.focus();
      return;
    }
    const name = fullName(patient);
    const request = {
      patientId: patient.id,
      consultationId: openWork.data?.consultationId,
      metadata: Object.fromEntries(
        Object.entries(order).map(([field, value]) => [field, value?.trim() || null])
      ),
    };
    void (againstAdvice
      ? run(
          () =>
            leaveAgainstAdvice({
              ...request,
              reason: risks.trim(),
              metadata: { ...request.metadata, capacityChecked, formSigned },
            }),
          `${name} left against medical advice. This is on record.`
        )
      : run(() => start(request), `Discharge of ${name} started`));
  };

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted p-4">
          <div className="min-w-0">
            <p className="break-words text-lg font-semibold">{fullName(patient)}</p>
            <PatientFacts patient={patient} />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onChangePatient}>
            Change patient
          </Button>
        </div>

        {openWork.isError ? (
          <DataError
            resource="the last visit and the tests that are not back yet"
            onRetry={() => void openWork.refetch()}
          />
        ) : (
          !!openWork.data?.pendingTests.length && (
            <Alert variant="warning">
              <TriangleAlert />
              <AlertTitle>
                Results not back yet:{' '}
                {openWork.data.pendingTests.map((test) => test.test_name).join(', ')}
              </AlertTitle>
              <AlertDescription>Write below who will read them.</AlertDescription>
            </Alert>
          )
        )}

        <Field
          id="discharge-diagnosis"
          label={againstAdvice ? 'Diagnosis (optional)' : 'Diagnosis'}
          error={errorFor('diagnosis', 'Write the diagnosis.')}
        >
          <Input
            id="discharge-diagnosis"
            data-autofocus="true"
            value={order.diagnosis}
            onChange={(event) => set('diagnosis')(event.target.value)}
            aria-required={!againstAdvice}
            aria-invalid={(tried && missing.diagnosis) || undefined}
            aria-describedby="discharge-diagnosis-error"
          />
          {openWork.data?.diagnosis && openWork.data.diagnosis !== order.diagnosis && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-auto min-h-9 max-w-full whitespace-normal py-2 text-left"
              onClick={() => set('diagnosis')(openWork.data.diagnosis)}
            >
              Use “{openWork.data.diagnosis}” from the visit of {formatDay(openWork.data.visitedAt)}
            </Button>
          )}
        </Field>

        {!againstAdvice && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Choice
                id="discharge-goingTo"
                label="Going to"
                options={GOING_TO}
                value={order.goingTo}
                onValueChange={set('goingTo')}
                error={errorFor('goingTo', 'Choose where the patient goes.')}
              />
              <Choice
                id="discharge-condition"
                label="Condition when leaving"
                options={CONDITION}
                value={order.condition}
                onValueChange={set('condition')}
                error={errorFor('condition', 'Choose the condition.')}
              />
              <Field id="discharge-followup-date" label="Follow-up date (optional)">
                <Input
                  id="discharge-followup-date"
                  type="date"
                  value={order.followUpDate ?? ''}
                  onChange={(event) => set('followUpDate')(event.target.value)}
                />
              </Field>
              <Field id="discharge-followup-with" label="Follow-up with (optional)">
                <Input
                  id="discharge-followup-with"
                  value={order.followUpWith ?? ''}
                  onChange={(event) => set('followUpWith')(event.target.value)}
                />
              </Field>
            </div>
            <Field id="discharge-instructions" label="Summary and instructions (optional)">
              <Textarea
                id="discharge-instructions"
                rows={4}
                value={order.instructions ?? ''}
                onChange={(event) => set('instructions')(event.target.value)}
                aria-describedby="discharge-instructions-hint"
              />
              <p id="discharge-instructions-hint" className="text-sm text-muted-foreground">
                What was done, what to avoid, and when to come back at once.
              </p>
            </Field>
          </>
        )}

        <div className="space-y-4 rounded-xl border p-4">
          <Tick
            id="discharge-against-advice"
            checked={againstAdvice}
            onCheckedChange={setAgainstAdvice}
            label="The patient is leaving against medical advice"
            detail="Recorded at once. Pharmacy, billing and the nurse do not have to clear it."
          />
          {againstAdvice && (
            <div className="space-y-4 border-t pt-4">
              <Tick
                id="discharge-capacity"
                checked={capacityChecked}
                onCheckedChange={setCapacityChecked}
                label="I checked that the patient understands the decision and can make it"
                error={errorFor('capacity', 'Needed before the patient can leave.')}
              />
              <Tick
                id="discharge-form"
                checked={formSigned}
                onCheckedChange={setFormSigned}
                label="The patient signed the form, or refused to sign in front of a witness"
                error={errorFor('form', 'Needed before the patient can leave.')}
              />
              <ReasonField
                id="discharge-risks"
                label="Risks you explained, and why the patient is leaving"
                value={risks}
                onValueChange={setRisks}
                hint="This stays in the record."
                showError={tried}
              />
            </div>
          )}
        </div>
        <NotSaved error={error} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
          Cancel
        </Button>
        <Button
          type="button"
          variant={againstAdvice ? 'destructive' : 'default'}
          onClick={submit}
          loading={isPending}
        >
          {againstAdvice ? 'Record leaving against advice' : 'Sign and start'}
        </Button>
      </DialogFooter>
    </>
  );
}

function Choice({
  id,
  label,
  options,
  value,
  onValueChange,
  error,
}: {
  id: string;
  label: string;
  options: string[];
  value: string;
  onValueChange: (value: string) => void;
  error?: string;
}) {
  return (
    <Field id={id} label={label} error={error}>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger
          id={id}
          aria-required="true"
          aria-invalid={!!error || undefined}
          aria-describedby={`${id}-error`}
        >
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
