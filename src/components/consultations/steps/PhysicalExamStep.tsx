import { useState } from 'react';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { X } from 'lucide-react';
import { StepHeading, StepSection } from './StepSection';

interface PhysicalExamStepProps {
  data: Record<string, any>;
  onUpdate: (field: string, value: any) => void;
}

const EXAM_SYSTEMS = [
  { key: 'general', label: 'General Appearance' },
  { key: 'heent', label: 'HEENT' },
  { key: 'cardiovascular', label: 'Cardiovascular' },
  { key: 'respiratory', label: 'Respiratory' },
  { key: 'gastrointestinal', label: 'Gastrointestinal' },
  { key: 'musculoskeletal', label: 'Musculoskeletal' },
  { key: 'neurological', label: 'Neurological' },
  { key: 'skin', label: 'Skin' },
];

export function PhysicalExamStep({ data, onUpdate }: PhysicalExamStepProps) {
  const [newSymptom, setNewSymptom] = useState('');
  const physicalExam = data.physical_examination || {};
  const symptoms = data.symptoms || [];

  const handleExamChange = (system: string, value: string) => {
    onUpdate('physical_examination', { ...physicalExam, [system]: value });
  };

  const addSymptom = () => {
    if (newSymptom.trim()) {
      onUpdate('symptoms', [...symptoms, newSymptom.trim()]);
      setNewSymptom('');
    }
  };

  const removeSymptom = (index: number) => {
    onUpdate(
      'symptoms',
      symptoms.filter((_: string, i: number) => i !== index)
    );
  };

  return (
    <div className="space-y-6">
      <StepHeading
        title="Physical Examination"
        description="Document findings from the physical examination. At least one is needed to continue."
      />

      <div className="space-y-2">
        <Label htmlFor="new-symptom">Reported symptoms</Label>
        <div className="flex gap-2">
          <Input
            id="new-symptom"
            placeholder="Add a symptom..."
            value={newSymptom}
            onChange={(e) => setNewSymptom(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && addSymptom()}
          />
          <Button type="button" variant="outline" onClick={addSymptom} aria-label="Add symptom">
            Add
          </Button>
        </div>
        {symptoms.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="Symptoms added">
            {symptoms.map((symptom: string, index: number) => (
              <li key={`${symptom}-${index}`} className="max-w-full">
                <Badge variant="secondary" className="whitespace-normal py-1 text-sm">
                  {symptom}
                  <button
                    type="button"
                    onClick={() => removeSymptom(index)}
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
          {EXAM_SYSTEMS.map((system) => (
            <div key={system.key} className="space-y-2">
              <Label htmlFor={system.key}>{system.label}</Label>
              <Textarea
                id={system.key}
                className="min-h-20"
                value={physicalExam[system.key] || ''}
                onChange={(e) => handleExamChange(system.key, e.target.value)}
              />
            </div>
          ))}
        </div>
      </StepSection>
    </div>
  );
}
