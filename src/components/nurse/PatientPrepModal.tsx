import { useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';
import { OctagonAlert } from 'lucide-react';
import { focusFirstInvalid } from './focusFirstInvalid';
import { VitalField, type VitalKey } from './VitalField';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { writeIntakeToPatientRecord } from '@/modules/order-safety';
import { useAuth } from '@/contexts/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { evaluateVitalSigns } from '@/modules/vital-signs';

interface VitalsData {
  temperature: number | '';
  blood_pressure_systolic: number | '';
  blood_pressure_diastolic: number | '';
  heart_rate: number | '';
  respiratory_rate: number | '';
  oxygen_saturation: number | '';
  weight: number | '';
  height: number | '';
  pain_scale: number | '';
}

/** Form field, the key `evaluateVitalSigns` reports its errors under, and how the field is shown. */
const VITAL_FIELDS: { field: keyof VitalsData; vital: VitalKey; label?: string }[] = [
  { field: 'blood_pressure_systolic', vital: 'bloodPressureSystolic' },
  { field: 'blood_pressure_diastolic', vital: 'bloodPressureDiastolic' },
  { field: 'heart_rate', vital: 'heartRate' },
  { field: 'oxygen_saturation', vital: 'oxygenSaturation', label: 'O2 saturation' },
  { field: 'temperature', vital: 'temperature' },
  { field: 'respiratory_rate', vital: 'respiratoryRate' },
  { field: 'pain_scale', vital: 'painScale', label: 'Pain scale' },
  { field: 'weight', vital: 'weightKg' },
  { field: 'height', vital: 'heightCm' },
];

const PLACEHOLDERS: Partial<Record<keyof VitalsData, string>> = {
  blood_pressure_systolic: 'Systolic',
  blood_pressure_diastolic: 'Diastolic',
};

interface PatientPrepModalProps {
  patient: any;
  queueEntry: any;
  open: boolean;
  onClose: () => void;
  onComplete: () => void;
}

export function PatientPrepModal({
  patient,
  queueEntry,
  open,
  onClose,
  onComplete,
}: PatientPrepModalProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [vitals, setVitals] = useState<VitalsData>({
    temperature: '',
    blood_pressure_systolic: '',
    blood_pressure_diastolic: '',
    heart_rate: '',
    respiratory_rate: '',
    oxygen_saturation: '',
    weight: '',
    height: '',
    pain_scale: '',
  });

  const [chiefComplaint, setChiefComplaint] = useState('');
  const [allergies, setAllergies] = useState('');
  const [currentMedications, setCurrentMedications] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const hasValue = (value: number | '') => value !== '' && Number.isFinite(Number(value));

  const handleVitalChange = (field: keyof VitalsData, vital: VitalKey, value: string) => {
    setVitals((prev) => ({ ...prev, [field]: value === '' ? '' : Number(value) }));
    setErrors((prev) => ({
      ...prev,
      [vital]: '',
      ...(vital.startsWith('bloodPressure') && { bloodPressure: '' }),
    }));
  };

  const calculateBMI = () => {
    if (vitals.weight && vitals.height) {
      const weightKg = Number(vitals.weight);
      const heightM = Number(vitals.height) / 100; // cm to metres
      return (weightKg / (heightM * heightM)).toFixed(1);
    }
    return null;
  };

  const handleSubmit = async () => {
    const evaluation = evaluateVitalSigns({
      temperature: vitals.temperature,
      temperatureUnit: 'celsius',
      heartRate: vitals.heart_rate,
      bloodPressureSystolic: vitals.blood_pressure_systolic,
      bloodPressureDiastolic: vitals.blood_pressure_diastolic,
      respiratoryRate: vitals.respiratory_rate,
      oxygenSaturation: vitals.oxygen_saturation,
      painScale: vitals.pain_scale,
      weightKg: vitals.weight,
      heightCm: vitals.height,
    });

    if (!evaluation.isValid) {
      setErrors(evaluation.validationErrors);
      toast.error('Correct the highlighted vital signs');
      focusFirstInvalid();
      return;
    }

    if (!chiefComplaint.trim()) {
      setErrors((prev) => ({ ...prev, chiefComplaint: 'Chief complaint is required' }));
      toast.error('Chief complaint is required');
      focusFirstInvalid();
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        ...vitals,
        temperature_celsius: evaluation.normalized.temperatureCelsius,
        temperature_fahrenheit: evaluation.normalized.temperatureFahrenheit,
        news2_score: evaluation.news2.totalScore,
        news2_risk: evaluation.news2.riskLevel,
        bmi: evaluation.normalized.bmi ?? (calculateBMI() ? Number(calculateBMI()) : null),
        recorded_at: new Date().toISOString(),
        recorded_by: user?.id,
      };

      // Prefer RPC flow, but gracefully fallback when the function is not deployed.
      const { error: transactionError } = await supabase.rpc('complete_patient_prep', {
        p_patient_id: patient.id,
        p_queue_entry_id: queueEntry.id,
        p_vitals_data: payload,
        p_chief_complaint: chiefComplaint,
        p_allergies: allergies || null,
        p_current_medications: currentMedications || null,
        p_nurse_notes: notes || null,
      });

      if (transactionError) {
        const rpcMessage = (transactionError.message || '').toLowerCase();
        const rpcCode = transactionError.code || '';
        // Fallback for: function not found (42883), undefined table (42P01),
        // raised exception inside the function (P0001/XX000), or "does not exist" messages.
        const shouldFallback =
          rpcMessage.includes('function') ||
          rpcMessage.includes('does not exist') ||
          rpcCode === '42883' ||
          rpcCode === '42P01' ||
          rpcCode === 'P0001' ||
          rpcCode === 'XX000';
        if (!shouldFallback) {
          throw transactionError;
        }

        const { error: checklistError } = await supabase.from('patient_prep_checklists').upsert({
          patient_id: patient.id,
          queue_entry_id: queueEntry.id,
          hospital_id: patient.hospital_id,
          vitals_completed: true,
          chief_complaint_recorded: true,
          ready_for_doctor: true,
          notes: notes || null,
        });
        if (checklistError) throw checklistError;

        const { error: queueError } = await supabase
          .from('patient_queue')
          .update({ status: 'waiting', notes: chiefComplaint, service_start_time: null })
          .eq('id', queueEntry.id);
        if (queueError) throw queueError;
      }

      // Check for critical vital signs using standardized NEWS2 evaluation engine
      if (evaluation.criticalAlert.isCritical) {
        await supabase.from('notifications').insert({
          hospital_id: patient.hospital_id,
          recipient_id: queueEntry.assigned_to ?? queueEntry.assigned_doctor_id,
          type: 'critical_vitals',
          title: `CRITICAL: Abnormal Vital Signs (NEWS2: ${evaluation.news2.totalScore})`,
          message: `${patient.first_name} ${patient.last_name}: ${evaluation.criticalAlert.summary}`,
          priority: 'critical',
          data: {
            patient_id: patient.id,
            queue_entry_id: queueEntry.id,
            critical_values: evaluation.criticalAlert.criticalFlags,
            news2: evaluation.news2,
            vitals: evaluation.normalized,
          },
        });

        toast.warning(
          `Critical vital signs detected (${evaluation.news2.riskLevel.toUpperCase()} risk) — doctor alerted immediately`
        );
      }

      // CLIN-14: make intake allergies/medications visible to prescribing safety checks.
      const intakeWrite = await writeIntakeToPatientRecord(patient.id, {
        allergies,
        currentMedications,
      });
      if (!intakeWrite.ok)
        toast.warning(
          'Allergies/medications could not be saved to the patient record. Update the record before prescribing.'
        );

      toast.success('Patient prep completed');
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      queryClient.invalidateQueries({ queryKey: ['patient-prep-checklists'] });
      queryClient.invalidateQueries({ queryKey: ['pending-handovers'] });
      queryClient.invalidateQueries({ queryKey: ['patients-ready-for-doctor'] });
      queryClient.invalidateQueries({ queryKey: ['nurse-queue'] });
      onComplete();
      onClose();
    } catch (error: any) {
      console.error('Error completing patient prep:', error);
      toast.error(
        error?.message
          ? `Failed to complete patient prep: ${error.message}`
          : 'Failed to complete patient prep'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const bmi = calculateBMI();

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Patient preparation</DialogTitle>
          <DialogDescription>
            <span className="font-semibold text-foreground">
              {patient.first_name} {patient.last_name}
            </span>{' '}
            MRN: <span className="identifier text-foreground">{patient.mrn}</span>
          </DialogDescription>
          {patient.allergies?.length > 0 && (
            <p className="flex items-start gap-1.5 text-sm font-medium text-destructive">
              <OctagonAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Allergies on record: {patient.allergies.join(', ')}
            </p>
          )}
        </DialogHeader>

        <div className="space-y-6">
          <section aria-labelledby="prep-vitals" className="space-y-3">
            <div>
              <h3 id="prep-vitals" className="text-base font-semibold">
                Vital signs
              </h3>
              <p className="text-sm text-muted-foreground">Normal ranges are for adults.</p>
            </div>
            <div className="grid grid-cols-1 gap-4 min-[360px]:grid-cols-2 sm:grid-cols-3">
              {VITAL_FIELDS.map(({ field, vital, label }) => (
                <VitalField
                  key={field}
                  id={`prep-${field}`}
                  vital={vital}
                  label={label}
                  placeholder={PLACEHOLDERS[field]}
                  value={vitals[field]}
                  onValueChange={(value) => handleVitalChange(field, vital, value)}
                  error={
                    errors[vital] ||
                    (vital === 'bloodPressureSystolic' && errors.bloodPressure) ||
                    undefined
                  }
                />
              ))}
            </div>
            {bmi && (
              <p className="text-sm text-muted-foreground">
                BMI <span className="font-semibold tabular-nums text-foreground">{bmi}</span>
              </p>
            )}

            {((hasValue(vitals.temperature) && Number(vitals.temperature) > 102) ||
              (hasValue(vitals.blood_pressure_systolic) &&
                Number(vitals.blood_pressure_systolic) > 180) ||
              (hasValue(vitals.heart_rate) && Number(vitals.heart_rate) > 120) ||
              (hasValue(vitals.oxygen_saturation) && Number(vitals.oxygen_saturation) < 95)) && (
              <Alert variant="destructive">
                <OctagonAlert />
                <AlertDescription>
                  <strong>Critical values detected:</strong> Please notify the doctor immediately.
                </AlertDescription>
              </Alert>
            )}
          </section>

          <section aria-labelledby="prep-history" className="space-y-4 border-t pt-6">
            <h3 id="prep-history" className="text-base font-semibold">
              Reason and history
            </h3>
            <div className="space-y-2">
              <Label htmlFor="prep-complaint">Chief complaint *</Label>
              <Textarea
                id="prep-complaint"
                value={chiefComplaint}
                onChange={(e) => {
                  setChiefComplaint(e.target.value);
                  setErrors((prev) => ({ ...prev, chiefComplaint: '' }));
                }}
                placeholder="What brings the patient in today?"
                aria-required="true"
                aria-invalid={errors.chiefComplaint ? true : undefined}
                aria-describedby={errors.chiefComplaint ? 'prep-complaint-error' : undefined}
              />
              {errors.chiefComplaint && (
                <p id="prep-complaint-error" className="text-sm text-destructive">
                  {errors.chiefComplaint}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="prep-allergies">Known allergies</Label>
              <Input
                id="prep-allergies"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                placeholder="List any known allergies (NKDA if none)"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="prep-medications">Current medications</Label>
              <Textarea
                id="prep-medications"
                value={currentMedications}
                onChange={(e) => setCurrentMedications(e.target.value)}
                placeholder="List current medications and dosages"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="prep-notes">Notes for the doctor</Label>
              <Textarea id="prep-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} loading={isSubmitting}>
            Complete prep & notify doctor
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
