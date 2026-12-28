import { useState } from 'react';
import { describeConfidence } from '@/components/ai/confidence';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import { CPTCodeMapper } from '../CPTCodeMapper';
import { StructuredDiagnosis, DIAGNOSIS_TYPES, ICD10Code } from '@/types/icd10';
import { useAIClinicalSuggestions } from '@/hooks/useAIClinicalSuggestions';
import { useAIClinicalSupport } from '@/hooks/useAIClinicalSupport';
import { toast } from 'sonner';
import { StepHeading, StepSection } from './StepSection';

const INSIGHT_TITLES = {
  drug_interaction: 'Drug Interaction Alert',
  clinical_guideline: 'Clinical Guideline',
  risk_assessment: 'Risk Assessment',
};

interface DiagnosisStepEnhancedProps {
  data: Record<string, any>;
  onUpdate: (field: string, value: any) => void;
  patientId?: string;
}

export function DiagnosisStepEnhanced({ data, onUpdate, patientId }: DiagnosisStepEnhancedProps) {
  // AI Clinical Support
  const { generateDifferentialDiagnosisAsync, isGeneratingDiagnosis } = useAIClinicalSupport();
  const { aiInsights } = useAIClinicalSuggestions(patientId);

  // Get diagnoses from data, supporting both old and new formats
  const structuredDiagnoses: StructuredDiagnosis[] = data.diagnoses || [];
  const legacyProvisional = data.provisional_diagnosis || [];
  const legacyFinal = data.final_diagnosis || [];

  const addDiagnosis = (icd10: ICD10Code, type: StructuredDiagnosis['type'] = 'primary') => {
    const newDiagnosis: StructuredDiagnosis = {
      id: crypto.randomUUID(),
      icd_code: icd10.code,
      description: icd10.short_description,
      type,
      added_at: new Date().toISOString(),
    };

    // Check if already added
    if (structuredDiagnoses.some((d) => d.icd_code === icd10.code)) {
      return;
    }

    onUpdate('diagnoses', [...structuredDiagnoses, newDiagnosis]);
  };

  const removeDiagnosis = (id: string) => {
    onUpdate(
      'diagnoses',
      structuredDiagnoses.filter((d) => d.id !== id)
    );
  };

  const updateDiagnosisType = (id: string, type: StructuredDiagnosis['type']) => {
    onUpdate(
      'diagnoses',
      structuredDiagnoses.map((d) => (d.id === id ? { ...d, type } : d))
    );
  };

  const handleGenerateDifferentialDiagnosis = async () => {
    if (!patientId) return;

    try {
      const symptoms = data.symptoms || [];
      const vitals = data.vitals || {};

      const results = await generateDifferentialDiagnosisAsync({
        symptoms,
        patientHistory: data.history_of_present_illness || '',
        vitals,
      });

      if (!Array.isArray(results) || results.length === 0) {
        toast.info('No AI differential diagnoses were generated for the current clinical context.');
        return;
      }

      const additions: StructuredDiagnosis[] = results
        .filter((diagnosis) => diagnosis?.condition)
        .filter(
          (diagnosis) =>
            !structuredDiagnoses.some((existing) => existing.description === diagnosis.condition)
        )
        .map((diagnosis) => ({
          id: crypto.randomUUID(),
          icd_code: diagnosis.icd10_code || 'AI-SUGGESTED',
          description: diagnosis.condition,
          type: structuredDiagnoses.length === 0 ? 'primary' : 'differential',
          added_at: new Date().toISOString(),
          notes: diagnosis.evidence?.length
            ? `AI evidence: ${diagnosis.evidence.join(', ')}`
            : 'AI-suggested differential diagnosis',
        }));

      if (additions.length === 0) {
        toast.info('AI suggestions were already present in this assessment.');
        return;
      }

      onUpdate('diagnoses', [...structuredDiagnoses, ...additions]);
      toast.success(
        `Added ${additions.length} AI diagnosis suggestion${additions.length > 1 ? 's' : ''}.`
      );
    } catch (error) {
      console.error('Failed to generate differential diagnosis:', error);
      toast.error('Unable to generate AI differential diagnoses right now.');
    }
  };

  const updateDiagnosisNotes = (id: string, notes: string) => {
    onUpdate(
      'diagnoses',
      structuredDiagnoses.map((d) => (d.id === id ? { ...d, notes } : d))
    );
  };

  const setPrimaryDiagnosis = (id: string) => {
    onUpdate(
      'diagnoses',
      structuredDiagnoses.map((d) => ({
        ...d,
        type: d.id === id ? 'primary' : d.type === 'primary' ? 'secondary' : d.type,
      }))
    );
  };

  const primaryDiagnosis = structuredDiagnoses.find((d) => d.type === 'primary');

  return (
    <div className="space-y-6">
      <StepHeading
        title="Assessment - Diagnosis"
        description="Search and add ICD-10 coded diagnoses. Designate primary, secondary, differential, or rule-out."
      />

      <div className="space-y-3">
        <ICD10Autocomplete
          label="Add Diagnosis"
          onSelect={(code) =>
            addDiagnosis(code, structuredDiagnoses.length === 0 ? 'primary' : 'secondary')
          }
          placeholder="Search by ICD-10 code or description..."
        />
        {structuredDiagnoses.length > 0 ? (
          <ul aria-label="Diagnoses" className="divide-y border-y">
            {structuredDiagnoses.map((diagnosis) => (
              <DiagnosisRow
                key={diagnosis.id}
                diagnosis={diagnosis}
                onTypeChange={(type) => updateDiagnosisType(diagnosis.id, type)}
                onSetPrimary={() => setPrimaryDiagnosis(diagnosis.id)}
                onNotesChange={(notes) => updateDiagnosisNotes(diagnosis.id, notes)}
                onRemove={() => removeDiagnosis(diagnosis.id)}
              />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            No diagnoses added yet. The first one you add is set as primary; you can change this
            later.
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="clinical_reasoning">Clinical Reasoning</Label>
        <Textarea
          id="clinical_reasoning"
          value={data.clinical_reasoning || ''}
          onChange={(e) => onUpdate('clinical_reasoning', e.target.value)}
          placeholder="Document your clinical reasoning for the diagnosis, including key findings that support your assessment..."
          className="min-h-24"
        />
      </div>

      {patientId && (
        <StepSection
          title={
            <>
              AI Differential Diagnosis <Badge variant="secondary">Beta</Badge>
            </>
          }
          description="Suggestions are added to your list above as entries to check. Remove any that do not fit."
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleGenerateDifferentialDiagnosis}
              loading={isGeneratingDiagnosis}
            >
              Generate AI Suggestions
            </Button>
          }
        >
          {aiInsights.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium">Clinical insights</h4>
              {aiInsights.map((insight, idx) => (
                <Alert
                  key={`insight-${idx}`}
                  role={insight.severity === 'high' ? 'alert' : 'status'}
                  variant={
                    insight.severity === 'high'
                      ? 'destructive'
                      : insight.severity === 'medium'
                        ? 'warning'
                        : 'default'
                  }
                >
                  <AlertTitle className="flex flex-wrap items-baseline gap-x-3">
                    {INSIGHT_TITLES[insight.type]}
                    <span className="font-normal">
                      {insight.severity} severity
                      {insight.confidence ? `, ${describeConfidence(insight.confidence)}` : ''}
                    </span>
                  </AlertTitle>
                  <AlertDescription>
                    <p>{insight.message}</p>
                    <p className="font-medium">{insight.recommendation}</p>
                  </AlertDescription>
                </Alert>
              ))}
            </div>
          )}
        </StepSection>
      )}

      {primaryDiagnosis && (
        <CPTCodeMapper
          selectedCodes={data.cpt_codes || []}
          onChange={(codes) => onUpdate('cpt_codes', codes)}
          diagnosisCode={primaryDiagnosis.icd_code}
        />
      )}

      {(legacyProvisional.length > 0 || legacyFinal.length > 0) && (
        <StepSection title="Legacy Diagnoses (Pre-ICD-10)">
          <ul className="space-y-1 text-sm">
            {legacyProvisional.map((d: string, i: number) => (
              <li key={`prov-${i}`}>{d} (Provisional)</li>
            ))}
            {legacyFinal.map((d: string, i: number) => (
              <li key={`final-${i}`}>{d} (Final)</li>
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
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const noteId = `diagnosis-note-${diagnosis.id}`;

  return (
    <li className="space-y-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <p className="text-sm font-medium">{diagnosis.description}</p>
          <p className="identifier text-muted-foreground">{diagnosis.icd_code}</p>
          {diagnosis.notes && draftNote === null && (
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
            onClick={() => setDraftNote(diagnosis.notes || '')}
          >
            {diagnosis.notes ? 'Edit note' : 'Add note'}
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

      {draftNote !== null && (
        <div className="space-y-2">
          <Label htmlFor={noteId}>Note for this diagnosis</Label>
          <Textarea
            id={noteId}
            autoFocus
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setDraftNote(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onNotesChange(draftNote);
                setDraftNote(null);
              }}
            >
              Save Note
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
