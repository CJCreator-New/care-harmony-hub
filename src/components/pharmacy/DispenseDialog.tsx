import { useState } from 'react';
import { OctagonAlert, ShieldAlert } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { Field } from '@/components/inventory/Field';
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
import { Textarea } from '@/components/ui/textarea';
import { parseThread } from '@/lib/clinical/prescriptionThread';
import {
  useDispensePrescription,
  useMedications,
  type Prescription,
  type SafetyFindingRecord,
} from '@/lib/hooks/pharmacy';
import { sourceInWords, type DispenseResult } from '@/modules/prescription-dispensing';
import { getRoleLabel } from '@/types/rbac';

import { DispenseLineFields } from './DispenseLineFields';
import {
  dispenseLines,
  fieldId,
  isPartLine,
  toDispenseLine,
  type LineEdit,
  type LineField,
} from './dispenseLines';
import type { MedicineLabel } from './medicineLabel';
import { MedicineLabels } from './MedicineLabels';
import { PrescriptionNotes } from './PrescriptionNotes';

const WITNESS_ROLES = ['pharmacist', 'nurse', 'doctor', 'admin'] as const;

interface DispenseDialogProps {
  prescription: Prescription;
  onClose: () => void;
  onDispensed: (result: DispenseResult, labels: MedicineLabel[]) => void;
  /** Leaves this dialog for a question to the prescriber. */
  onAsk: (question: string) => void;
}

/**
 * Everything is filled in that the prescription and the stock already say, so a full supply takes
 * two ticks and one press. Opened only for a prescription that is approved.
 */
export function DispenseDialog({ prescription, onClose, onDispensed, onAsk }: DispenseDialogProps) {
  const { patient, prescriber } = prescription;
  const { data: stock, isLoading, isError, refetch } = useMedications();
  const { mutateAsync: dispense, isPending } = useDispensePrescription();

  const [edits, setEdits] = useState<Record<string, LineEdit>>({});
  const [checks, setChecks] = useState({ identity: false, packs: false });
  const [witness, setWitness] = useState({ name: '', role: '', photoId: false, counted: false });
  const [text, setText] = useState('');
  const [rest, setRest] = useState<'open' | 'closed'>('open');
  const [showProblems, setShowProblems] = useState(false);
  const [refusal, setRefusal] = useState<string>();
  const [failed, setFailed] = useState<DispenseResult>();
  const [labels, setLabels] = useState<MedicineLabel[]>();

  const thread = parseThread(prescription.notes);
  const lines = dispenseLines(prescription, edits, stock ?? [], {
    hasAnswer: thread.messages.some(({ role }) => role === 'doctor'),
  });
  const givesSomething = lines.some(({ amount }) => amount > 0);
  const isPart = lines.some(isPartLine);
  const needsWitness = lines.some((line) => line.needsSecondCheck);
  const needsReason = isPart || needsWitness;
  // Only when some was given before. A prescription nobody wants is for the prescriber to cancel.
  const isClosingOnly =
    !givesSomething && isPart && rest === 'closed' && lines.some(({ given }) => given !== 0);
  if (!givesSomething && !isClosingOnly) {
    const first = lines.find(({ remaining }) => remaining !== 0);
    if (first) first.problems.quantity ??= 'Enter how many to give';
  }

  // One message for each thing that is missing, by the id of its field, from top to bottom.
  const problems: Record<string, string> = {};
  for (const { item, problems: found } of lines)
    for (const [field, message] of Object.entries(found))
      problems[fieldId(item.id, field as LineField)] = message;
  if (needsWitness) {
    if (!witness.name.trim()) problems['witness-name'] = 'Write the name of the witness';
    if (!witness.role) problems['witness-role'] = 'Choose the role of the witness';
    if (!witness.photoId) problems['witness-photo-id'] = 'Check the photo ID';
    if (!witness.counted) problems['witness-counted'] = 'The witness has to count';
  }
  if (needsReason && !text.trim())
    problems['dispense-text'] = isPart
      ? 'Write why it is not given in full'
      : 'Write why this medicine is given';
  if (givesSomething) {
    if (!checks.identity) problems['check-identity'] = 'Check who the patient is';
    if (!checks.packs) problems['check-packs'] = 'Check the packs';
  }
  const labelsNow = (): MedicineLabel[] =>
    lines
      .filter(({ amount }) => amount > 0)
      .map((line) => ({
        item: line.item,
        quantity: line.amount,
        detail: line.stock
          ? sourceInWords(toDispenseLine(line).source, line.item.medication_name)
          : null,
      }));
  const errorFor = (id: string) => (showProblems ? problems[id] : undefined);
  const describe = (id: string) => ({
    id,
    'aria-invalid': !!errorFor(id),
    'aria-describedby': errorFor(id) ? `${id}-error` : undefined,
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isPending || !stock) return;
    const [first] = Object.keys(problems);
    if (first) {
      setShowProblems(true);
      document.getElementById(first)?.focus();
      return;
    }
    setRefusal(undefined);
    try {
      const result = await dispense({
        prescriptionId: prescription.id,
        seenVersion: prescription.version,
        lines: lines.map((line) => toDispenseLine(line, edits[line.item.id])),
        ...(needsReason ? { reason: text } : { note: text }),
        isRestClosed: isPart && rest === 'closed',
        ...(needsWitness && {
          witness: {
            name: witness.name,
            role: getRoleLabel(witness.role as (typeof WITNESS_ROLES)[number]),
          },
        }),
      });
      if (result.isComplete) onDispensed(result, labelsNow());
      else setFailed(result);
    } catch (error) {
      setRefusal((error as Error).message);
    }
  };

  const tick = (
    id: string,
    checked: boolean,
    onChange: (checked: boolean) => void,
    label: string
  ) => (
    <div className="space-y-1">
      <div className="flex items-start gap-3">
        <Checkbox
          {...describe(id)}
          className="mt-0.5"
          checked={checked}
          onCheckedChange={(next) => onChange(next === true)}
        />
        <Label htmlFor={id} className="font-normal">
          {label}
        </Label>
      </div>
      {errorFor(id) && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {errorFor(id)}
        </p>
      )}
    </div>
  );

  const findings: SafetyFindingRecord[] = [
    ...(prescription.allergy_alerts ?? []),
    ...(prescription.drug_interactions ?? []),
  ].filter(({ title }) => title);

  return (
    <Dialog open onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {failed ? 'Not everything was dispensed' : 'Dispense medicines'}
          </DialogTitle>
          <DialogDescription>
            {patient
              ? `${patient.first_name} ${patient.last_name}, ${patient.mrn}`
              : 'Patient not recorded'}
            {prescriber && `. Prescribed by Dr. ${prescriber.first_name} ${prescriber.last_name}`}.
          </DialogDescription>
        </DialogHeader>

        {failed ? (
          <FailedDispense result={failed} onClose={onClose} />
        ) : isError ? (
          <DataError resource="the stock" onRetry={() => void refetch()} />
        ) : isLoading || !stock ? (
          <div role="status" aria-label="Loading the stock" className="space-y-3">
            {prescription.items.map(({ id }) => (
              <Skeleton key={id} className="h-40 w-full" />
            ))}
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-5 text-sm">
            {findings.length > 0 && (
              <Alert variant="warning">
                <ShieldAlert aria-hidden="true" />
                <AlertTitle>Found when it was prescribed and checked</AlertTitle>
                <AlertDescription>
                  <ul className="space-y-1">
                    {findings.map(({ title, override }, index) => (
                      <li key={index} className="break-words">
                        {title}
                        {override?.reason && ` (reason given: ${override.reason})`}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            <PrescriptionNotes notes={prescription.notes} />

            <ul aria-label="Medicines" className="divide-y border-y">
              {lines.map((line) => (
                <DispenseLineFields
                  key={line.item.id}
                  line={line}
                  edit={edits[line.item.id] ?? {}}
                  stock={stock}
                  showProblems={showProblems}
                  onChange={(edit) => setEdits((all) => ({ ...all, [line.item.id]: edit }))}
                  onAsk={onAsk}
                />
              ))}
            </ul>

            {isPart && (
              <fieldset>
                <legend className="mb-2 font-semibold">What happens with the rest?</legend>
                <RadioGroup
                  value={rest}
                  onValueChange={(value) => setRest(value as typeof rest)}
                  className="gap-3"
                >
                  <div className="flex items-start gap-3">
                    <RadioGroupItem id="rest-open" value="open" className="mt-0.5" />
                    <Label htmlFor="rest-open" className="font-normal">
                      Give it later. The prescription stays in the queue.
                    </Label>
                  </div>
                  <div className="flex items-start gap-3">
                    <RadioGroupItem id="rest-closed" value="closed" className="mt-0.5" />
                    <Label htmlFor="rest-closed" className="font-normal">
                      Do not give it. The prescription is finished.
                    </Label>
                  </div>
                </RadioGroup>
              </fieldset>
            )}

            {needsWitness && (
              <fieldset className="space-y-4">
                <legend className="mb-2 font-semibold">
                  Second check for a controlled or high-alert medicine
                </legend>
                <div className="grid items-start gap-4 sm:grid-cols-2">
                  <Field
                    id="witness-name"
                    label="Name of the witness"
                    error={errorFor('witness-name')}
                  >
                    <Input
                      {...describe('witness-name')}
                      autoComplete="off"
                      value={witness.name}
                      onChange={(event) => setWitness({ ...witness, name: event.target.value })}
                    />
                  </Field>
                  <Field
                    id="witness-role"
                    label="Role of the witness"
                    error={errorFor('witness-role')}
                  >
                    <Select
                      value={witness.role}
                      onValueChange={(role) => setWitness({ ...witness, role })}
                    >
                      <SelectTrigger {...describe('witness-role')}>
                        <SelectValue placeholder="Choose a role" />
                      </SelectTrigger>
                      <SelectContent>
                        {WITNESS_ROLES.map((role) => (
                          <SelectItem key={role} value={role}>
                            {getRoleLabel(role)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                {tick(
                  'witness-photo-id',
                  witness.photoId,
                  (photoId) => setWitness({ ...witness, photoId }),
                  'The patient, or the person who collects it, showed a photo ID'
                )}
                {tick(
                  'witness-counted',
                  witness.counted,
                  (counted) => setWitness({ ...witness, counted }),
                  'The witness counted the medicine and checked who the patient is'
                )}
              </fieldset>
            )}

            <Field
              id="dispense-text"
              label={needsReason ? 'Reason' : 'Note (optional)'}
              error={errorFor('dispense-text')}
            >
              <Textarea
                {...describe('dispense-text')}
                rows={2}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </Field>

            {!isClosingOnly && (
              <fieldset className="space-y-3">
                <legend className="mb-2 font-semibold">Before you hand it over</legend>
                {tick(
                  'check-identity',
                  checks.identity,
                  (identity) => setChecks({ ...checks, identity }),
                  'I checked the patient’s name and MRN'
                )}
                {tick(
                  'check-packs',
                  checks.packs,
                  (packs) => setChecks({ ...checks, packs }),
                  'I checked the medicine, expiry date and label on every pack'
                )}
              </fieldset>
            )}

            {refusal && (
              <Alert variant="destructive">
                <OctagonAlert aria-hidden="true" />
                <AlertTitle>Not dispensed</AlertTitle>
                <AlertDescription>{refusal}</AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                className="sm:mr-auto"
                disabled={isPending || !givesSomething}
                onClick={() => setLabels(labelsNow())}
              >
                Print labels
              </Button>
              <Button type="button" variant="outline" disabled={isPending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={isPending}>
                {isClosingOnly ? 'Finish without the rest' : isPart ? 'Dispense part' : 'Dispense'}
              </Button>
            </DialogFooter>
          </form>
        )}
        {labels && (
          <MedicineLabels
            prescription={prescription}
            labels={labels}
            onClose={() => setLabels(undefined)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const OUTCOME = {
  given: 'Given and taken from stock',
  not_given: 'Not given. The prescription still has it to give.',
  record_wrong:
    'Not taken from stock, but the prescription says that it was given. Tell your administrator.',
} as const;

/** Stays open until the pharmacist has read it: some of it was done and some was not. */
function FailedDispense({ result, onClose }: { result: DispenseResult; onClose: () => void }) {
  return (
    <div className="space-y-5 text-sm">
      <Alert variant="destructive">
        <OctagonAlert aria-hidden="true" />
        <AlertTitle>Hand over only what is marked as given</AlertTitle>
        <AlertDescription>
          <ul className="space-y-2">
            {result.lines.map((line) => (
              <li key={line.itemId} className="break-words">
                <span className="font-medium">
                  {line.quantity} {line.name}
                </span>
                <br />
                {OUTCOME[line.state]}
                {line.reason && ` Reason: ${line.reason}.`}
              </li>
            ))}
          </ul>
        </AlertDescription>
      </Alert>
      {result.warnings.map((warning) => (
        <p key={warning}>{warning}</p>
      ))}
      <DialogFooter>
        <Button onClick={onClose}>Close</Button>
      </DialogFooter>
    </div>
  );
}
