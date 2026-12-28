import { useId, useState } from 'react';
import { ChevronDown, TriangleAlert } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Label } from '@/components/ui/label';
import {
  useAIAssistance,
  useAISuggestions,
  type AISuggestions,
  type AIVisitDetails,
} from '@/hooks/useAIAssistance';

type SuggestedDiagnosis = AISuggestions['diagnoses'][number];

interface AISuggestionsPanelProps {
  consultationId: string;
  /** Read when the doctor asks, so the suggestions match what is on screen. */
  getVisit: () => AIVisitDetails;
  /** Codes already on the assessment. */
  addedCodes: string[];
  onAddDiagnosis: (diagnosis: SuggestedDiagnosis) => void;
}

/**
 * Optional second opinion for the doctor. It is not rendered unless the hospital has
 * switched AI on, it stays closed until opened, and nothing in the visit waits for it.
 */
export function AISuggestionsPanel(props: AISuggestionsPanelProps) {
  const { enabled } = useAIAssistance();
  return enabled ? <Panel {...props} /> : null;
}

function Panel({ consultationId, getVisit, addedCodes, onAddDiagnosis }: AISuggestionsPanelProps) {
  const [agreed, setAgreed] = useState(false);
  const { mutate, data, error, isPending } = useAISuggestions(consultationId);
  const id = useId();

  return (
    <Collapsible className="surface">
      <h2>
        <CollapsibleTrigger className="group flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-5 py-3 text-left text-base font-semibold">
          AI suggestions (optional)
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform duration-press group-data-[state=open]:rotate-180"
          />
        </CollapsibleTrigger>
      </h2>
      <CollapsibleContent>
        <div className="space-y-4 border-t p-5">
          <p className="text-sm text-muted-foreground">
            Sends the age, sex, complaint, findings, medicines and allergies on this page to an
            outside AI service. The patient&apos;s name and phone number are removed. You decide
            what to use.
          </p>
          <div className="flex items-start gap-3">
            <Checkbox
              id={`${id}-agreed`}
              className="mt-0.5"
              checked={agreed}
              onCheckedChange={(value) => setAgreed(value === true)}
            />
            <Label htmlFor={`${id}-agreed`} className="font-normal">
              The patient has agreed to this
            </Label>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!agreed}
            loading={isPending}
            onClick={() => mutate(getVisit())}
          >
            {data ? 'Get new suggestions' : 'Get suggestions'}
          </Button>

          <div role="status" className="text-sm">
            {isPending && 'Usually takes under a minute. You can keep working.'}
            {!isPending && error && <p className="text-destructive">{error.message}</p>}
            {!isPending && data && <span className="sr-only">Suggestions are ready below.</span>}
          </div>

          {data && !isPending && (
            <Suggestions data={data} addedCodes={addedCodes} onAddDiagnosis={onAddDiagnosis} />
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Suggestions({
  data,
  addedCodes,
  onAddDiagnosis,
}: {
  data: AISuggestions;
} & Pick<AISuggestionsPanelProps, 'addedCodes' | 'onAddDiagnosis'>) {
  const { urgent, diagnoses, questions, tests } = data;
  if (!urgent.length && !diagnoses.length && !questions.length && !tests.length) {
    return <p className="text-sm">There was not enough on this page to suggest anything.</p>;
  }

  return (
    <div className="space-y-5 text-sm">
      {urgent.length > 0 && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>Check now</AlertTitle>
          <AlertDescription>
            <ul className="space-y-1">
              {urgent.map((sign) => (
                <li key={sign}>{sign}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {diagnoses.length > 0 && (
        <section>
          <h3 className="font-semibold">Diagnoses to consider</h3>
          <ul className="divide-y">
            {diagnoses.map((diagnosis) => {
              const added = addedCodes.includes(diagnosis.icd10);
              return (
                <li key={diagnosis.name} className="space-y-1 py-3">
                  <p className="font-medium">{diagnosis.name}</p>
                  <p className="text-muted-foreground">{diagnosis.why}</p>
                  {diagnosis.icd10 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={added}
                      onClick={() => onAddDiagnosis(diagnosis)}
                    >
                      {added ? 'Added' : 'Add as differential'}
                      <span className="sr-only">
                        {' '}
                        {diagnosis.name}, {diagnosis.icd10}
                      </span>
                    </Button>
                  ) : (
                    <p>No matching ICD-10 code. Search for it in the Diagnosis step.</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {questions.length > 0 && (
        <section>
          <h3 className="font-semibold">Ask or examine</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {questions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </section>
      )}

      {tests.length > 0 && (
        <section>
          <h3 className="font-semibold">Tests to consider</h3>
          <ul className="mt-1 space-y-2">
            {tests.map((test) => (
              <li key={test.name}>
                <span className="font-medium">{test.name}</span>
                <span className="block text-muted-foreground">{test.why}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-muted-foreground">
        AI can be wrong or miss things. Medicines still go through the safety checks in the
        Treatment plan step.
      </p>
    </div>
  );
}
