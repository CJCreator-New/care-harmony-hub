import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { writeIntakeToPatientRecord } from '@/modules/order-safety';
import { useQueryClient } from '@tanstack/react-query';
import { useActiveQueue } from '@/hooks/useQueue';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { usePatients } from '@/lib/hooks/patients';
import { focusFirstInvalid } from './focusFirstInvalid';
import { PredictiveAlerts } from './PredictiveAlerts';
import { VitalField } from './VitalField';

interface Patient {
  id: string;
  first_name: string;
  last_name: string;
  mrn: string;
}

interface RecordVitalsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: Patient | null;
  consultationId?: string;
  showPatientSelector?: boolean;
  onComplete?: () => void;
}

interface VitalsData {
  blood_pressure_systolic: string;
  blood_pressure_diastolic: string;
  heart_rate: string;
  temperature: string;
  respiratory_rate: string;
  oxygen_saturation: string;
  weight: string;
  height: string;
  pain_level: string;
  notes: string;
  chief_complaint: string;
  allergies: string;
  current_medications: string;
  nurse_notes: string;
  // Structured observations
  patient_anxious: boolean;
  language_barrier: boolean;
  family_present: boolean;
  requires_assistance: boolean;
  pain_management_needed: boolean;
  mobility_concerns: boolean;
  mark_critical: boolean;
  requires_followup: boolean;
}

const VITAL_FIELDS = [
  { field: 'blood_pressure_systolic', vital: 'bloodPressureSystolic', id: 'systolic-input' },
  { field: 'blood_pressure_diastolic', vital: 'bloodPressureDiastolic', id: 'diastolic-input' },
  { field: 'heart_rate', vital: 'heartRate', id: 'heart_rate_input' },
  { field: 'oxygen_saturation', vital: 'oxygenSaturation', id: 'spo2-input' },
  { field: 'temperature', vital: 'temperature', id: 'temp-input' },
  { field: 'respiratory_rate', vital: 'respiratoryRate', id: 'resp-input' },
] as const;

const OBSERVATIONS = [
  { field: 'patient_anxious', label: 'Patient anxious or nervous' },
  { field: 'language_barrier', label: 'Language barrier present' },
  { field: 'family_present', label: 'Family member present' },
  { field: 'requires_assistance', label: 'Requires special assistance' },
  { field: 'pain_management_needed', label: 'Pain management needed' },
  { field: 'mobility_concerns', label: 'Mobility concerns' },
] as const;

const FLAGS = [
  { field: 'mark_critical', label: 'Mark as critical for doctor review' },
  { field: 'requires_followup', label: 'Requires follow-up documentation' },
] as const;

export function RecordVitalsModal({
  open,
  onOpenChange,
  patient: initialPatient,
  consultationId,
  showPatientSelector = false,
  onComplete,
}: RecordVitalsModalProps) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const { data: queueEntries } = useActiveQueue();
  const { data: patientsData, isError: patientsError } = usePatients();
  const allPatients = patientsData?.patients || [];
  const { isOnline, queueAction } = useOfflineSync();

  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(initialPatient);
  const [patientSelectionError, setPatientSelectionError] = useState(false);
  const [chiefComplaintError, setChiefComplaintError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [vitals, setVitals] = useState<VitalsData>({
    blood_pressure_systolic: '',
    blood_pressure_diastolic: '',
    heart_rate: '',
    temperature: '',
    respiratory_rate: '',
    oxygen_saturation: '',
    weight: '',
    height: '',
    pain_level: '',
    notes: '',
    chief_complaint: '',
    allergies: '',
    current_medications: '',
    nurse_notes: '',
    // Structured observations
    patient_anxious: false,
    language_barrier: false,
    family_present: false,
    requires_assistance: false,
    pain_management_needed: false,
    mobility_concerns: false,
    mark_critical: false,
    requires_followup: false,
  });

  // Update selected patient when initialPatient changes
  useEffect(() => {
    if (initialPatient) {
      setSelectedPatient(initialPatient);
      setPatientSelectionError(false);
    }
  }, [initialPatient]);

  // Get unique patients from queue
  const patientsInQueue =
    queueEntries
      ?.filter(
        (entry, index, self) =>
          entry.patient && index === self.findIndex((e) => e.patient?.id === entry.patient?.id)
      )
      .map((entry) => entry.patient as Patient) || [];

  // Always include all patients, with queue patients at the top
  const allPatientsMapped = allPatients.map((p) => ({
    id: p.id,
    first_name: p.first_name,
    last_name: p.last_name,
    mrn: p.mrn,
  }));

  // Combine: queue patients first, then other patients (avoid duplicates)
  const queuePatientIds = new Set(patientsInQueue.map((p) => p.id));
  const otherPatients = allPatientsMapped.filter((p) => !queuePatientIds.has(p.id));
  const availablePatients = [...patientsInQueue, ...otherPatients];

  const handleChange = (field: keyof VitalsData, value: string | boolean) => {
    setVitals((prev) => ({ ...prev, [field]: value }));
  };

  const calculateBMI = () => {
    const weight = parseFloat(vitals.weight);
    const height = parseFloat(vitals.height);
    if (!isNaN(weight) && !isNaN(height) && height > 0 && weight > 0) {
      const heightInMeters = height / 100;
      return (weight / (heightInMeters * heightInMeters)).toFixed(1);
    }
    return null;
  };

  const resetForm = () => {
    setVitals({
      blood_pressure_systolic: '',
      blood_pressure_diastolic: '',
      heart_rate: '',
      temperature: '',
      respiratory_rate: '',
      oxygen_saturation: '',
      weight: '',
      height: '',
      pain_level: '',
      notes: '',
      chief_complaint: '',
      allergies: '',
      current_medications: '',
      nurse_notes: '',
      patient_anxious: false,
      language_barrier: false,
      family_present: false,
      requires_assistance: false,
      pain_management_needed: false,
      mobility_concerns: false,
      mark_critical: false,
      requires_followup: false,
    });
    setSelectedPatient(null);
  };

  const handleSubmit = async () => {
    if (!selectedPatient) {
      setPatientSelectionError(true);
      toast.error('Choose a patient');
      focusFirstInvalid();
      return;
    }
    setPatientSelectionError(false);

    if (!vitals.chief_complaint.trim()) {
      setChiefComplaintError(true);
      toast.error('Chief complaint is required');
      focusFirstInvalid();
      return;
    }
    setChiefComplaintError(false);

    setIsSubmitting(true);
    try {
      const bmi = calculateBMI();

      if (!profile?.id) {
        throw new Error('User profile not loaded. Please log in again.');
      }

      const vitalsPayload = {
        patient_id: selectedPatient.id,
        consultation_id: consultationId || null,
        recorded_by: profile.id,
        blood_pressure_systolic: vitals.blood_pressure_systolic
          ? parseInt(vitals.blood_pressure_systolic)
          : null,
        blood_pressure_diastolic: vitals.blood_pressure_diastolic
          ? parseInt(vitals.blood_pressure_diastolic)
          : null,
        heart_rate: vitals.heart_rate ? parseInt(vitals.heart_rate) : null,
        temperature: vitals.temperature ? parseFloat(vitals.temperature) : null,
        respiratory_rate: vitals.respiratory_rate ? parseInt(vitals.respiratory_rate) : null,
        oxygen_saturation: vitals.oxygen_saturation ? parseInt(vitals.oxygen_saturation) : null,
        weight: vitals.weight ? parseFloat(vitals.weight) : null,
        height: vitals.height ? parseFloat(vitals.height) : null,
        pain_level: vitals.pain_level ? parseInt(vitals.pain_level) : null,
        bmi: bmi ? parseFloat(bmi) : null,
        notes:
          [
            vitals.notes ? `Notes: ${vitals.notes}` : null,
            vitals.chief_complaint ? `Chief Complaint: ${vitals.chief_complaint}` : null,
            vitals.allergies ? `Allergies: ${vitals.allergies}` : null,
            vitals.current_medications
              ? `Current Medications: ${vitals.current_medications}`
              : null,
            vitals.nurse_notes ? `Nurse Notes: ${vitals.nurse_notes}` : null,
            vitals.patient_anxious ? `Observation: Patient appears anxious` : null,
            vitals.language_barrier ? `Observation: Language barrier present` : null,
            vitals.family_present ? `Observation: Family present` : null,
            vitals.requires_assistance ? `Observation: Requires assistance` : null,
            vitals.pain_management_needed ? `Observation: Pain management needed` : null,
            vitals.mobility_concerns ? `Observation: Mobility concerns` : null,
            vitals.mark_critical ? `CRITICAL STATUS MARKED` : null,
            vitals.requires_followup ? `Requires Follow-up` : null,
          ]
            .filter(Boolean)
            .join('\n') || null,
      };

      // ADR-0013: bedside vitals are low-risk and may be captured offline.
      if (!isOnline) {
        queueAction('create', 'vital_signs', {
          ...vitalsPayload,
          client_recorded_at: new Date().toISOString(),
        });
        toast('Vitals waiting to sync', {
          description: 'They sync when the connection returns.',
        });
        resetForm();
        onComplete?.();
        onOpenChange(false);
        return;
      }

      const { error } = await supabase.from('vital_signs').insert(vitalsPayload);

      if (error) {
        console.error('Supabase insert error:', { code: error.code, hint: error.hint });
        const errorMessage = error.message || 'Failed to record vitals';
        throw new Error(errorMessage);
      }

      // CLIN-14: make intake allergies/medications visible to prescribing safety checks.
      const intakeWrite = await writeIntakeToPatientRecord(selectedPatient.id, {
        allergies: vitals.allergies,
        currentMedications: vitals.current_medications,
      });
      if (!intakeWrite.ok)
        toast.warning(
          'Allergies/medications could not be saved to the patient record. Update the record before prescribing.'
        );

      toast.success('Vitals recorded successfully');
      queryClient.invalidateQueries({ queryKey: ['vital-signs'] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      queryClient.invalidateQueries({ queryKey: ['consultations'] });

      resetForm();
      onComplete?.();
      onOpenChange(false);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      console.error('Error recording vitals:', errorMessage);
      toast.error(`Failed to record vitals: ${errorMessage}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const bmi = calculateBMI();

  const clinicalAlerts = [
    parseFloat(vitals.temperature) > 38.0 &&
      'Temperature elevated - consider documenting associated symptoms',
    parseInt(vitals.heart_rate) > 100 && 'Heart rate elevated - assess for tachycardia causes',
    parseInt(vitals.blood_pressure_systolic) > 140 &&
      'Blood pressure elevated - monitor for hypertension',
    parseInt(vitals.oxygen_saturation) < 95 && 'Oxygen saturation low - assess respiratory status',
    parseInt(vitals.pain_level) > 7 &&
      'Severe pain reported - pain management interventions needed',
  ].filter((alert): alert is string => Boolean(alert));

  const renderCheckbox = ({ field, label }: { field: keyof VitalsData; label: string }) => (
    <label
      key={field}
      htmlFor={field}
      className="flex min-h-9 cursor-pointer items-center gap-3 text-sm touch:min-h-11"
    >
      <Checkbox
        id={field}
        checked={vitals[field] as boolean}
        onCheckedChange={(checked) => handleChange(field, checked === true)}
      />
      {label}
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-2xl"
        initialFocusSelector={
          showPatientSelector && !selectedPatient ? '#record-vitals-patient' : undefined
        }
      >
        <DialogHeader>
          <DialogTitle>Record vitals</DialogTitle>
          <DialogDescription>
            {selectedPatient && !showPatientSelector ? (
              <>
                Patient:{' '}
                <span className="font-semibold text-foreground">
                  {selectedPatient.first_name} {selectedPatient.last_name}
                </span>{' '}
                <span className="identifier text-foreground">{selectedPatient.mrn}</span>
              </>
            ) : (
              'Choose the patient, then enter what you measured. Leave a field empty if it was not taken.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {showPatientSelector && (
            <div className="space-y-2">
              <Label htmlFor="record-vitals-patient">Patient *</Label>
              <Combobox
                id="record-vitals-patient"
                options={availablePatients.map((patient) => ({
                  value: patient.id,
                  label: `${patient.first_name} ${patient.last_name}`,
                  detail: queuePatientIds.has(patient.id)
                    ? `${patient.mrn}, in queue`
                    : patient.mrn,
                }))}
                value={selectedPatient?.id || ''}
                onValueChange={(value) => {
                  const patient = availablePatients.find((p) => p.id === value);
                  setSelectedPatient(patient || null);
                  setPatientSelectionError(false);
                }}
                placeholder="Choose a patient"
                searchPlaceholder="Name or MRN"
                emptyMessage="No matching patients"
                aria-invalid={patientSelectionError}
                aria-describedby="record-vitals-patient-note"
              />
              <p
                id="record-vitals-patient-note"
                className={
                  patientSelectionError || patientsError
                    ? 'text-sm text-destructive'
                    : 'text-sm text-muted-foreground'
                }
              >
                {patientSelectionError
                  ? 'Choose a patient before you save.'
                  : patientsError
                    ? 'The patient list could not be loaded. Only patients in the queue are shown.'
                    : 'Patients in the queue are listed first.'}
              </p>
            </div>
          )}

          <section aria-labelledby="record-vitals-signs" className="space-y-3">
            <div>
              <h3 id="record-vitals-signs" className="text-base font-semibold">
                Vital signs
              </h3>
              <p className="text-sm text-muted-foreground">Normal ranges are for adults.</p>
            </div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-4 min-[360px]:grid-cols-2 sm:grid-cols-3">
              {VITAL_FIELDS.map(({ field, vital, id }) => (
                <VitalField
                  key={id}
                  id={id}
                  vital={vital}
                  value={vitals[field]}
                  onValueChange={(value) => handleChange(field, value)}
                />
              ))}
              <VitalField
                id="pain-input"
                vital="painScale"
                min="0"
                max="10"
                value={vitals.pain_level}
                onValueChange={(value) => handleChange('pain_level', value)}
              />
              <VitalField
                id="weight-input"
                vital="weightKg"
                value={vitals.weight}
                onValueChange={(value) => handleChange('weight', value)}
              />
              <VitalField
                id="height-input"
                vital="heightCm"
                value={vitals.height}
                onValueChange={(value) => handleChange('height', value)}
              />
            </div>
            {bmi && (
              <p className="text-sm text-muted-foreground">
                BMI <span className="font-semibold tabular-nums text-foreground">{bmi}</span>
              </p>
            )}

            {clinicalAlerts.length > 0 && (
              <Alert variant="warning">
                <AlertTriangle />
                <AlertDescription className="mb-0.5 font-semibold">
                  Clinical alerts
                </AlertDescription>
                <AlertDescription>
                  <ul className="list-disc space-y-1 pl-4">
                    {clinicalAlerts.map((alert) => (
                      <li key={alert}>{alert}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {selectedPatient && (
              <PredictiveAlerts
                patientId={selectedPatient.id}
                vitals={{
                  blood_pressure: `${vitals.blood_pressure_systolic}/${vitals.blood_pressure_diastolic}`,
                  heart_rate: vitals.heart_rate,
                  temperature: vitals.temperature,
                  resp_rate: vitals.respiratory_rate,
                  oxygen_sat: vitals.oxygen_saturation,
                }}
              />
            )}
          </section>

          <section aria-labelledby="record-vitals-history" className="space-y-4 border-t pt-6">
            <h3 id="record-vitals-history" className="text-base font-semibold">
              Reason and history
            </h3>
            <div className="space-y-2">
              <Label htmlFor="chief_complaint">Chief complaint *</Label>
              <Textarea
                id="chief_complaint"
                placeholder="What brings the patient in today?"
                value={vitals.chief_complaint}
                onChange={(e) => {
                  handleChange('chief_complaint', e.target.value);
                  if (e.target.value.trim()) setChiefComplaintError(false);
                }}
                aria-required="true"
                aria-invalid={chiefComplaintError}
                aria-describedby={chiefComplaintError ? 'chief_complaint_error' : undefined}
                rows={2}
              />
              {chiefComplaintError && (
                <p id="chief_complaint_error" role="alert" className="text-sm text-destructive">
                  Chief complaint is required
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="allergies">Known allergies</Label>
              <Textarea
                id="allergies"
                placeholder="List any known allergies (NKDA if none)"
                value={vitals.allergies}
                onChange={(e) => handleChange('allergies', e.target.value)}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="current_medications">Current medications</Label>
              <Textarea
                id="current_medications"
                placeholder="List current medications and dosages"
                value={vitals.current_medications}
                onChange={(e) => handleChange('current_medications', e.target.value)}
                rows={2}
              />
            </div>
          </section>

          <section aria-labelledby="record-vitals-notes" className="space-y-4 border-t pt-6">
            <h3 id="record-vitals-notes" className="text-base font-semibold">
              Observations and notes
            </h3>
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Observations</legend>
              <div className="grid gap-x-4 sm:grid-cols-2">{OBSERVATIONS.map(renderCheckbox)}</div>
            </fieldset>
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Flags for the doctor</legend>
              <div className="grid gap-x-4 sm:grid-cols-2">{FLAGS.map(renderCheckbox)}</div>
            </fieldset>

            <div className="space-y-2">
              <Label htmlFor="note-template">Add a note template</Label>
              <Select
                onValueChange={(value) => {
                  const templates = {
                    stable:
                      'Patient alert and oriented x3. Vital signs stable. No acute distress noted.',
                    anxious:
                      'Patient appears anxious about procedure. Provided reassurance and education.',
                    family: "Family member present and updated on patient's condition and plan.",
                    assistance:
                      'Patient requires assistance with ambulation. Fall risk assessment completed.',
                    pain: 'Patient reporting pain. Pain management interventions initiated.',
                    language: 'Language barrier identified. Interpreter services requested.',
                  };
                  if (templates[value as keyof typeof templates]) {
                    handleChange(
                      'nurse_notes',
                      vitals.nurse_notes +
                        (vitals.nurse_notes ? '\n\n' : '') +
                        templates[value as keyof typeof templates]
                    );
                  }
                }}
              >
                <SelectTrigger id="note-template">
                  <SelectValue placeholder="Choose a template" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="stable">Patient stable - no concerns</SelectItem>
                  <SelectItem value="anxious">Patient anxious about procedure</SelectItem>
                  <SelectItem value="family">Family member present and updated</SelectItem>
                  <SelectItem value="assistance">Requires special assistance</SelectItem>
                  <SelectItem value="pain">Pain management needed</SelectItem>
                  <SelectItem value="language">Language barrier present</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="nurse_notes">Notes for the doctor</Label>
              <Textarea
                id="nurse_notes"
                value={vitals.nurse_notes}
                onChange={(e) => handleChange('nurse_notes', e.target.value)}
                rows={4}
                maxLength={2000}
                aria-describedby="nurse_notes_count"
              />
              <p id="nurse_notes_count" className="text-xs tabular-nums text-muted-foreground">
                {vitals.nurse_notes.length} of 2000 characters
              </p>
            </div>
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} loading={isSubmitting}>
            Save vitals
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
