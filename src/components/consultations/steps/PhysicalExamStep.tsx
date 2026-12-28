import { X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { UpdateVisit, VisitDraft } from '../useVisitDraft';
import { EXAM_SYSTEMS, examLabel } from '../visitRules';
import { StepHeading, StepSection } from './StepSection';

interface PhysicalExamStepProps {
  data: VisitDraft;
  onUpdate: UpdateVisit;
  /** The symptom being typed. The page keeps it, so that going on does not lose it. */
  newSymptom: string;
  onNewSymptom: (symptom: string) => void;
}

export function PhysicalExamStep({
  data,
  onUpdate,
  newSymptom,
  onNewSymptom,
}: PhysicalExamStepProps) {
  const { physical_examination: findings, symptoms } = data;
  const known = EXAM_SYSTEMS.map(({ key }) => key as string);
  // A finding from an older note is shown and can be corrected, never hidden.
  const systems = [...known, ...Object.keys(findings).filter((key) => !known.includes(key))];

  const addSymptom = () => {
    if (!newSymptom.trim()) return;
    onUpdate('symptoms', (now) => [...now, newSymptom.trim()]);
    onNewSymptom('');
  };

  return (
    <div className="space-y-6">
      <StepHeading
        title="Physical exam"
        description="Write what you examined and found. Leave the rest empty."
      />

      <div className="space-y-2">
        <Label htmlFor="new-symptom">Symptoms</Label>
        <div className="flex gap-2">
          <Input
            id="new-symptom"
            autoComplete="off"
            value={newSymptom}
            onChange={(e) => onNewSymptom(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.ctrlKey) return;
              e.preventDefault();
              addSymptom();
            }}
          />
          <Button type="button" variant="outline" onClick={addSymptom} aria-label="Add symptom">
            Add
          </Button>
        </div>
        {symptoms.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Symptoms added">
            {symptoms.map((symptom, index) => (
              <li key={`${symptom}-${index}`} className="max-w-full">
                <Badge variant="secondary" className="whitespace-normal py-1 text-sm">
                  {symptom}
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate('symptoms', (now) => now.filter((_, other) => other !== index))
                    }
                    aria-label={`Remove ${symptom}`}
                    className="-mr-1 inline-flex size-6 items-center justify-center rounded-md hover:bg-accent"
                  >
                    <X aria-hidden="true" />
                  </button>
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>

      <StepSection title="Examination by system">
        <div className="grid gap-4 md:grid-cols-2">
          {systems.map((key) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={key}>{examLabel(key)}</Label>
              <Textarea
                id={key}
                className="min-h-20"
                value={findings[key] || ''}
                onChange={(e) => {
                  const text = e.target.value;
                  onUpdate('physical_examination', (now) => ({ ...now, [key]: text }));
                }}
              />
            </div>
          ))}
        </div>
      </StepSection>
    </div>
  );
}
