import { useId, useState } from 'react';
import { differenceInDays, isValid, parseISO } from 'date-fns';

import { Field } from '@/components/inventory/Field';
import { ChoiceGroup } from '@/components/lab/ChoiceGroup';
import { labResults, orderNoteOf, type EnteredResult } from '@/components/lab/labOrder';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { OrderDialog } from '@/components/lab/OrderDialog';
import { StepFooter } from '@/components/lab/StepFooter';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  useSaveLabResult,
  type LabOrderWithPatient,
  type OrderPatient,
  type ResultOutcome,
} from '@/hooks/useLabOrders';
import { cn } from '@/lib/utils';
import {
  evaluateLabPanel,
  matchLabPanel,
  resolveParameterForPatient,
  type LabPanelDefinition,
  type LabPatientContext,
  type PanelEvaluationResult,
  type ParameterEvaluationResult,
} from '@/modules/critical-lab-escalation';

const ADULT_AGE = 18;

/** What decides which normal range applies. */
function rangeContext(patient: OrderPatient | null): LabPatientContext {
  const born = patient?.date_of_birth ? parseISO(patient.date_of_birth) : null;
  return {
    ageYears: born && isValid(born) ? differenceInDays(new Date(), born) / 365.25 : null,
    sex: patient?.gender,
  };
}

interface EnterResultDialogProps {
  order: LabOrderWithPatient | null;
  onClose: () => void;
  /** Another sample waits for a result, so "Save and next" has somewhere to go. */
  hasNext: boolean;
  onSaved: (outcome: ResultOutcome, goOn: boolean) => void;
}

export function EnterResultDialog({ order, onClose, ...rest }: EnterResultDialogProps) {
  return (
    <OrderDialog order={order} onClose={onClose} className="sm:max-w-2xl">
      {(toReport) => <ResultForm order={toReport} onClose={onClose} {...rest} />}
    </OrderDialog>
  );
}

function ResultForm({
  order,
  onClose,
  hasNext,
  onSaved,
}: Omit<EnterResultDialogProps, 'order'> & { order: LabOrderWithPatient }) {
  const id = useId();
  const save = useSaveLabResult();
  const panel = matchLabPanel(order.test_name);
  const patient = rangeContext(order.patient);
  const note = orderNoteOf(order);
  const { accession } = labResults(order);

  const [values, setValues] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const [isFlagged, setIsFlagged] = useState<'yes' | 'no' | ''>('');
  const [isRepeated, setIsRepeated] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [goesOn, setGoesOn] = useState(false);

  const evaluation = panel && evaluateLabPanel(panel, values, patient);
  const isCritical = !!evaluation?.hasCriticalPanic || isFlagged === 'yes';
  const hasValue = evaluation ? evaluation.results.length > 0 : !!text.trim();
  const isImpossible = Object.values(values).some((value) => Number(value) < 0);

  const enteredResult = (): EnteredResult => {
    const main = evaluation ? evaluation.formattedReport : text.trim();
    return {
      rawValues: panel ? values : { value: text.trim() },
      report: [main, remarks.trim()].filter(Boolean).join('\n\n'),
      isCritical,
      criticalSummary: isCritical ? evaluation?.criticalSummary || main : undefined,
    };
  };

  const submit = async (goOn: boolean) => {
    setGoesOn(goOn);
    try {
      onSaved(await save.mutateAsync({ order, result: enteredResult() }), goOn);
    } catch {
      // Said next to the buttons. The values stay in the form.
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Enter result</DialogTitle>
        <DialogDescription>
          {panel
            ? 'Fill in what was measured. Each value is compared with the normal range as you type.'
            : 'The app has no normal range for this test, so it cannot check the result for you.'}
        </DialogDescription>
      </DialogHeader>

      <LabOrderSummary order={order}>
        {note && <p className="break-words">Doctor’s note: {note}</p>}
        {(accession?.barcode || order.specimen_type) && (
          <p className="text-muted-foreground">
            {accession?.barcode && (
              <span className="identifier break-all">{accession.barcode}</span>
            )}{' '}
            {[order.specimen_type, accession?.containerType].filter(Boolean).join(', ')}
          </p>
        )}
      </LabOrderSummary>

      <div className="space-y-5">
        {panel && evaluation ? (
          <PanelValues
            panel={panel}
            patient={patient}
            evaluation={evaluation}
            values={values}
            onChange={(parameterId, value) => {
              setValues((entered) => ({ ...entered, [parameterId]: value }));
              // Another value needs another look.
              setIsRepeated(false);
            }}
          />
        ) : (
          <>
            <Field id={`${id}-text`} label="Result *">
              <Textarea
                id={`${id}-text`}
                rows={2}
                className="font-mono"
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setIsRepeated(false);
                }}
                aria-describedby={`${id}-text-hint`}
              />
              <p id={`${id}-text-hint`} className="text-sm text-muted-foreground">
                With the unit and the normal range: “5.8 %, normal below 5.7”.
              </p>
            </Field>
            <ChoiceGroup
              label="Is this result critical? *"
              columns={2}
              value={isFlagged}
              onValueChange={setIsFlagged}
              options={[
                { value: 'no', label: 'No' },
                { value: 'yes', label: 'Yes, a doctor must hear it now' },
              ]}
            />
          </>
        )}

        {isCritical && (
          <Alert variant="destructive">
            <AlertTitle>
              Critical{evaluation?.criticalSummary && `: ${evaluation.criticalSummary}`}
            </AlertTitle>
            <AlertDescription className="space-y-3">
              <p>
                When you save, the app sends the doctor a notice. Phone the doctor as well: the next
                step is the read-back.
              </p>
              <div className="flex items-start gap-3">
                <Checkbox
                  id={`${id}-repeated`}
                  className="mt-0.5"
                  checked={isRepeated}
                  onCheckedChange={(checked) => setIsRepeated(checked === true)}
                />
                <Label htmlFor={`${id}-repeated`} className="font-normal leading-normal">
                  I repeated the test or checked the sample, and the result is right
                </Label>
              </div>
            </AlertDescription>
          </Alert>
        )}

        <Field id={`${id}-remarks`} label="Remarks (optional)">
          <Textarea
            id={`${id}-remarks`}
            rows={2}
            value={remarks}
            onChange={(event) => setRemarks(event.target.value)}
            aria-describedby={`${id}-remarks-hint`}
          />
          <p id={`${id}-remarks-hint`} className="text-sm text-muted-foreground">
            The doctor and the patient can read this.
          </p>
        </Field>
      </div>

      <StepFooter
        error={save.error}
        onCancel={onClose}
        missing={[
          !hasValue && (panel ? 'at least one value' : 'the result'),
          isImpossible && 'a value that is not below 0',
          !panel && !isFlagged && 'whether it is critical',
          isCritical && !isRepeated && 'whether the critical result is right',
        ].filter((question): question is string => !!question)}
      >
        {(props) =>
          isCritical ? (
            <Button
              {...props}
              variant="destructive"
              onClick={() => void submit(false)}
              loading={save.isPending}
            >
              Save and record read-back
            </Button>
          ) : (
            <>
              {hasNext && (
                <Button
                  {...props}
                  variant="outline"
                  onClick={() => void submit(true)}
                  loading={save.isPending && goesOn}
                  disabled={props.disabled || save.isPending}
                >
                  Save and next
                </Button>
              )}
              <Button
                {...props}
                onClick={() => void submit(false)}
                loading={save.isPending && !goesOn}
                disabled={props.disabled || save.isPending}
              >
                Save result
              </Button>
            </>
          )
        }
      </StepFooter>
    </>
  );
}

interface PanelValuesProps {
  panel: LabPanelDefinition;
  patient: LabPatientContext;
  evaluation: PanelEvaluationResult;
  values: Record<string, string>;
  onChange: (parameterId: string, value: string) => void;
}

function PanelValues({ panel, patient, evaluation, values, onChange }: PanelValuesProps) {
  const id = useId();
  const isAdult = (patient.ageYears ?? 0) >= ADULT_AGE;
  return (
    <section aria-labelledby={`${id}-panel`} className="space-y-3">
      <h3 id={`${id}-panel`} className="text-sm font-semibold">
        {panel.panelName}
      </h3>
      {!isAdult && (
        <Alert variant="warning">
          <AlertDescription>
            {patient.ageYears == null
              ? 'The age of this patient is not recorded, so the normal ranges below are for adults.'
              : 'Most normal ranges below are for adults. Compare a child’s values with your own list too.'}
          </AlertDescription>
        </Alert>
      )}
      <ul className="divide-y border-y">
        {panel.parameters.map((base) => {
          const parameter = resolveParameterForPatient(base, patient);
          const { criticalLow, criticalHigh } = parameter;
          const inputId = `${id}-${parameter.id}`;
          const result = evaluation.results.find(({ parameterId }) => parameterId === parameter.id);
          const limits = [
            criticalLow !== undefined && `${criticalLow} or less`,
            criticalHigh !== undefined && `${criticalHigh} or more`,
          ].filter(Boolean);
          return (
            <li
              key={parameter.id}
              className={cn(
                'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_9.5rem_8rem]',
                result?.isCritical && 'bg-destructive-subtle'
              )}
            >
              <div className="min-w-0">
                <Label htmlFor={inputId}>{parameter.name}</Label>
                <p id={`${inputId}-range`} className="text-xs text-muted-foreground">
                  <span className="block">
                    Normal {parameter.normalMin} to {parameter.normalMax} {parameter.unit}
                  </span>
                  {limits.length > 0 && <span className="block">Critical {limits.join(', ')}</span>}
                </p>
              </div>
              <div className="relative w-36 sm:w-auto">
                <Input
                  id={inputId}
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min={0}
                  value={values[parameter.id] ?? ''}
                  onChange={(event) => onChange(parameter.id, event.target.value)}
                  // Scrolling the page over a number field must not change what was measured.
                  onWheel={(event) => event.currentTarget.blur()}
                  aria-describedby={`${inputId}-range ${inputId}-status`}
                  className={cn('pr-20 font-mono', result?.isCritical && 'border-destructive')}
                />
                <span
                  className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground"
                  aria-hidden="true"
                >
                  {parameter.unit}
                </span>
              </div>
              <div
                id={`${inputId}-status`}
                role="status"
                className="col-span-2 empty:hidden sm:col-span-1 sm:justify-self-end sm:empty:block"
              >
                {result && <ResultBadge status={result.status} />}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ResultBadge({ status }: Pick<ParameterEvaluationResult, 'status'>) {
  switch (status) {
    case 'critical_high':
      return <Badge variant="emergency">Critical high</Badge>;
    case 'critical_low':
      return <Badge variant="emergency">Critical low</Badge>;
    case 'high':
      return <Badge variant="warning">High</Badge>;
    case 'low':
      return <Badge variant="warning">Low</Badge>;
    case 'normal':
      return <Badge variant="success">Normal</Badge>;
  }
}
