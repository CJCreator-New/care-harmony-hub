import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { TriageAssessment, ESI_LEVELS, VitalSigns } from '@/types/nursing';
import { VitalField } from './VitalField';

const VITAL_FIELDS = [
  { field: 'blood_pressure_systolic', vital: 'bloodPressureSystolic' },
  { field: 'blood_pressure_diastolic', vital: 'bloodPressureDiastolic' },
  { field: 'heart_rate', vital: 'heartRate' },
  { field: 'oxygen_saturation', vital: 'oxygenSaturation' },
  { field: 'temperature', vital: 'temperatureFahrenheit' },
  { field: 'respiratory_rate', vital: 'respiratoryRate' },
] as const;

const SAFETY_CHECKS = [
  { field: 'requires_immediate_attention', label: 'Requires immediate attention' },
  { field: 'high_risk_situation', label: 'High-risk situation' },
  { field: 'allergies_verified', label: 'Allergies verified' },
  { field: 'medications_reviewed', label: 'Medications reviewed' },
] as const;

interface TriageAssessmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  patientId: string;
  appointmentId?: string;
  onSave: (assessment: Partial<TriageAssessment>) => void;
}

export const TriageAssessmentModal: React.FC<TriageAssessmentModalProps> = ({
  isOpen,
  onClose,
  patientId,
  appointmentId,
  onSave,
}) => {
  const [assessment, setAssessment] = useState<Partial<TriageAssessment>>({
    patient_id: patientId,
    appointment_id: appointmentId,
    esi_level: 3,
    chief_complaint: '',
    pain_score: 0,
    requires_immediate_attention: false,
    high_risk_situation: false,
    resource_needs: [],
    presenting_symptoms: [],
    allergies_verified: false,
    medications_reviewed: false,
    vital_signs: {},
  });

  const handleESIChange = (level: 1 | 2 | 3 | 4 | 5) => {
    setAssessment((prev) => ({ ...prev, esi_level: level }));
  };

  const handleVitalChange = (key: keyof VitalSigns, value: string) => {
    setAssessment((prev) => ({
      ...prev,
      vital_signs: {
        ...prev.vital_signs,
        [key]: parseFloat(value) || undefined,
      },
    }));
  };

  const handleSymptomToggle = (symptom: string) => {
    setAssessment((prev) => ({
      ...prev,
      presenting_symptoms: prev.presenting_symptoms?.includes(symptom)
        ? prev.presenting_symptoms.filter((s) => s !== symptom)
        : [...(prev.presenting_symptoms || []), symptom],
    }));
  };

  const handleResourceToggle = (resource: string) => {
    setAssessment((prev) => ({
      ...prev,
      resource_needs: prev.resource_needs?.includes(resource)
        ? prev.resource_needs.filter((r) => r !== resource)
        : [...(prev.resource_needs || []), resource],
    }));
  };

  const handleSave = () => {
    onSave({
      ...assessment,
      triage_start_time: new Date().toISOString(),
      triage_complete_time: new Date().toISOString(),
    });
    onClose();
  };

  const commonSymptoms = [
    'Chest Pain',
    'Shortness of Breath',
    'Abdominal Pain',
    'Headache',
    'Nausea/Vomiting',
    'Fever',
    'Dizziness',
    'Back Pain',
  ];

  const resourceOptions = [
    'Laboratory',
    'Radiology',
    'EKG',
    'IV Access',
    'Medications',
    'Specialist Consult',
  ];

  const renderCheckbox = (label: string, checked: boolean | undefined, onToggle: () => void) => {
    const id = `triage-${label.replace(/\W+/g, '-').toLowerCase()}`;
    return (
      <label
        key={id}
        htmlFor={id}
        className="flex min-h-9 cursor-pointer items-center gap-3 text-sm touch:min-h-11"
      >
        <Checkbox id={id} checked={checked} onCheckedChange={onToggle} />
        {label}
      </label>
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Triage assessment</DialogTitle>
          <DialogDescription>
            Set the Emergency Severity Index (ESI) level, then record the complaint and vitals.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <fieldset>
            <legend className="mb-2 text-base font-semibold">ESI level</legend>
            <RadioGroup
              value={String(assessment.esi_level)}
              onValueChange={(value) => handleESIChange(Number(value) as 1 | 2 | 3 | 4 | 5)}
              aria-label="ESI level"
              className="gap-0 divide-y rounded-xl border"
            >
              {ESI_LEVELS.map((level) => (
                <label
                  key={level.level}
                  htmlFor={`esi-${level.level}`}
                  className="flex cursor-pointer items-start gap-3 px-4 py-3"
                >
                  <RadioGroupItem
                    id={`esi-${level.level}`}
                    value={String(level.level)}
                    className="mt-0.5"
                  />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="flex flex-wrap justify-between gap-x-4">
                      <span className="font-semibold">
                        {level.level}. {level.description}
                      </span>
                      <span>Maximum wait: {level.max_wait_time}</span>
                    </span>
                    <span className="block text-muted-foreground">{level.criteria.join('. ')}</span>
                  </span>
                </label>
              ))}
            </RadioGroup>
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="triage-complaint">Chief complaint *</Label>
            <Textarea
              id="triage-complaint"
              value={assessment.chief_complaint}
              onChange={(e) =>
                setAssessment((prev) => ({ ...prev, chief_complaint: e.target.value }))
              }
              rows={3}
              aria-required="true"
              aria-describedby="triage-complaint-hint"
            />
            <p id="triage-complaint-hint" className="text-sm text-muted-foreground">
              In the patient's own words.
            </p>
          </div>

          <section aria-labelledby="triage-vitals" className="space-y-3">
            <div>
              <h3 id="triage-vitals" className="text-base font-semibold">
                Vital signs
              </h3>
              <p className="text-sm text-muted-foreground">
                Temperature is in °F on this form. Normal ranges are for adults.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 min-[360px]:grid-cols-2 sm:grid-cols-3">
              {VITAL_FIELDS.map(({ field, vital }) => (
                <VitalField
                  key={field}
                  id={`triage-${field}`}
                  vital={vital}
                  value={assessment.vital_signs?.[field] ?? ''}
                  onValueChange={(value) => handleVitalChange(field, value)}
                />
              ))}
              <VitalField
                id="triage-pain"
                vital="painScale"
                min="0"
                max="10"
                value={assessment.pain_score ?? 0}
                onValueChange={(value) =>
                  setAssessment((prev) => ({ ...prev, pain_score: parseInt(value) || 0 }))
                }
              />
            </div>
          </section>

          <fieldset>
            <legend className="mb-1 text-base font-semibold">Symptoms</legend>
            <div className="grid gap-x-4 min-[360px]:grid-cols-2">
              {commonSymptoms.map((symptom) =>
                renderCheckbox(symptom, assessment.presenting_symptoms?.includes(symptom), () =>
                  handleSymptomToggle(symptom)
                )
              )}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1 text-base font-semibold">Resources likely to be needed</legend>
            <div className="grid gap-x-4 min-[360px]:grid-cols-2">
              {resourceOptions.map((resource) =>
                renderCheckbox(resource, assessment.resource_needs?.includes(resource), () =>
                  handleResourceToggle(resource)
                )
              )}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1 text-base font-semibold">Safety</legend>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {SAFETY_CHECKS.map(({ field, label }) =>
                renderCheckbox(label, assessment[field], () =>
                  setAssessment((prev) => ({ ...prev, [field]: !prev[field] }))
                )
              )}
            </div>
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="triage-notes">Notes</Label>
            <Textarea
              id="triage-notes"
              value={assessment.notes || ''}
              onChange={(e) => setAssessment((prev) => ({ ...prev, notes: e.target.value }))}
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!assessment.chief_complaint}>
            Complete triage
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
