import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ICD10Autocomplete } from '../ICD10Autocomplete';
import { StructuredDiagnosis, DIAGNOSIS_TYPES, ICD10Code } from '@/types/icd10';
import type { UpdateVisit, VisitDraft } from '../useVisitDraft';
import { NEEDED } from '../visitRules';
import { StepHeading, StepSection } from './StepSection';

interface DiagnosisStepEnhancedProps {
  data: VisitDraft;
  onUpdate: UpdateVisit;
}

export function DiagnosisStepEnhanced({ data, onUpdate }: DiagnosisStepEnhancedProps) {
  const { diagnoses } = data;
  // Notes from before coded diagnoses hold names only.
  const olderNames = diagnoses.length > 0 ? [] : data.final_diagnosis;

  const add = (icd_code: string, description: string) =>
    onUpdate('diagnoses', (now) =>
      now.some(
        (one) =>
          (icd_code && one.icd_code === icd_code) ||
          one.description.toLowerCase() === description.toLowerCase()
      )
        ? now
        : [
            ...now,
            {
              id: crypto.randomUUID(),
              icd_code,
              description,
              type: now.length === 0 ? 'primary' : 'secondary',
              added_at: new Date().toISOString(),
            },
          ]
    );

  const change = (id: string, patch: Partial<StructuredDiagnosis>) =>
    onUpdate('diagnoses', (now) => now.map((one) => (one.id === id ? { ...one, ...patch } : one)));

  const makePrimary = (id: string) =>
    onUpdate('diagnoses', (now) =>
      now.map((one): StructuredDiagnosis =>
        one.id === id
          ? { ...one, type: 'primary' }
          : { ...one, type: one.type === 'primary' ? 'secondary' : one.type }
      )
    );

  return (
    <div className="space-y-6">
      <StepHeading
        title="Diagnosis"
        description="What you think it is. The first one you add is the main diagnosis."
      />

      <div className="space-y-3">
        <ICD10Autocomplete
          label="Add a diagnosis *"
          onSelect={(code: ICD10Code) => add(code.code, code.short_description)}
          onAddText={(text) => add('', text)}
        />
        {diagnoses.length > 0 ? (
          <ul aria-label="Diagnoses" className="divide-y border-y">
            {diagnoses.map((diagnosis) => (
              <DiagnosisRow
                key={diagnosis.id}
                diagnosis={diagnosis}
                onTypeChange={(type) => change(diagnosis.id, { type })}
                onSetPrimary={() => makePrimary(diagnosis.id)}
                onNotesChange={(notes) => change(diagnosis.id, { notes })}
                onRemove={() =>
                  onUpdate('diagnoses', (now) => now.filter((one) => one.id !== diagnosis.id))
                }
              />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{NEEDED.diagnosis}</p>
        )}
      </div>

      {olderNames.length > 0 && (
        <StepSection title="Diagnoses written before codes were used">
          <ul className="space-y-1 text-sm">
            {olderNames.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </StepSection>
      )}
    </div>
  );
}

interface DiagnosisRowProps {
  diagnosis: StructuredDiagnosis;
  onTypeChange: (type: StructuredDiagnosis['type']) => void;
  onSetPrimary: () => void;
  onNotesChange: (notes: string) => void;
  onRemove: () => void;
}

function DiagnosisRow({
  diagnosis,
  onTypeChange,
  onSetPrimary,
  onNotesChange,
  onRemove,
}: DiagnosisRowProps) {
  const [isNoteOpen, setIsNoteOpen] = useState(false);
  const noteId = `diagnosis-note-${diagnosis.id}`;

  return (
    <li className="space-y-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <p className="text-sm font-medium">{diagnosis.description}</p>
          <p className="identifier text-muted-foreground">{diagnosis.icd_code || 'No code'}</p>
          {diagnosis.notes && !isNoteOpen && (
            <p className="mt-1 text-sm text-muted-foreground">Note: {diagnosis.notes}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Select
            value={diagnosis.type}
            onValueChange={(v) => onTypeChange(v as StructuredDiagnosis['type'])}
          >
            <SelectTrigger className="h-9 w-32" aria-label={`Type of ${diagnosis.description}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DIAGNOSIS_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {diagnosis.type !== 'primary' && (
            <Button type="button" size="sm" variant="ghost" onClick={onSetPrimary}>
              Set as primary
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-expanded={isNoteOpen}
            onClick={() => setIsNoteOpen(!isNoteOpen)}
          >
            {isNoteOpen ? 'Close note' : diagnosis.notes ? 'Edit note' : 'Add note'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onRemove}
            aria-label={`Remove ${diagnosis.description}`}
          >
            Remove
          </Button>
        </div>
      </div>

      {isNoteOpen && (
        <div className="space-y-2">
          <Label htmlFor={noteId}>Why you think so</Label>
          <Textarea
            id={noteId}
            autoFocus
            value={diagnosis.notes || ''}
            onChange={(e) => onNotesChange(e.target.value)}
          />
        </div>
      )}
    </li>
  );
}
