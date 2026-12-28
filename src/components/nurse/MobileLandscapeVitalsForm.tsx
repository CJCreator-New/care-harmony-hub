import { useState } from 'react';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { focusFirstInvalid } from './focusFirstInvalid';
import { VitalField } from './VitalField';

const VITAL_FIELDS = [
  { field: 'systolic_bp', vital: 'bloodPressureSystolic' },
  { field: 'diastolic_bp', vital: 'bloodPressureDiastolic' },
  { field: 'heart_rate', vital: 'heartRate' },
  { field: 'spo2', vital: 'oxygenSaturation' },
  { field: 'temperature', vital: 'temperature' },
  { field: 'respiratory_rate', vital: 'respiratoryRate' },
  { field: 'pain_level', vital: 'painScale' },
  { field: 'weight', vital: 'weightKg' },
  { field: 'height', vital: 'heightCm' },
] as const;

interface MobileVitalsFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit?: (vitals: any) => void;
}

export function MobileLandscapeVitalsForm({ isOpen, onClose, onSubmit }: MobileVitalsFormProps) {
  const { queueAction, isOnline } = useOfflineSync();
  const { toast } = useToast();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    patient_id: '',
    systolic_bp: '',
    diastolic_bp: '',
    heart_rate: '',
    temperature: '',
    respiratory_rate: '',
    spo2: '',
    weight: '',
    height: '',
    pain_level: '',
    chief_complaint: '',
  });

  const validateVitals = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.patient_id.trim()) {
      newErrors.patient_id = 'Enter the patient ID';
    }

    if (formData.systolic_bp) {
      const sys = parseInt(formData.systolic_bp);
      if (sys < 40 || sys > 250) newErrors.systolic_bp = 'Enter a value from 40 to 250';
    }

    if (formData.diastolic_bp) {
      const dia = parseInt(formData.diastolic_bp);
      if (dia < 30 || dia > 150) newErrors.diastolic_bp = 'Enter a value from 30 to 150';
    }

    if (formData.heart_rate) {
      const hr = parseInt(formData.heart_rate);
      if (hr < 30 || hr > 220) newErrors.heart_rate = 'Enter a value from 30 to 220';
    }

    if (formData.temperature) {
      const temp = parseFloat(formData.temperature);
      if (temp < 35 || temp > 42) newErrors.temperature = 'Enter a value from 35 to 42 °C';
    }

    if (formData.respiratory_rate) {
      const rr = parseInt(formData.respiratory_rate);
      if (rr < 8 || rr > 50) newErrors.respiratory_rate = 'Enter a value from 8 to 50';
    }

    if (formData.spo2) {
      const spo2 = parseInt(formData.spo2);
      if (spo2 < 50 || spo2 > 100) newErrors.spo2 = 'Enter a value from 50 to 100%';
    }

    if (formData.weight) {
      const w = parseFloat(formData.weight);
      if (w < 1 || w > 300) newErrors.weight = 'Enter a value from 1 to 300 kg';
    }

    if (formData.height) {
      const h = parseFloat(formData.height);
      if (h < 30 || h > 250) newErrors.height = 'Enter a value from 30 to 250 cm';
    }

    if (formData.pain_level) {
      const pain = parseInt(formData.pain_level);
      if (pain < 0 || pain > 10) newErrors.pain_level = 'Enter a value from 0 to 10';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleInputChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    // Clear error for this field when user starts typing
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateVitals()) {
      toast({
        title: 'Vitals not saved',
        description: 'Correct the highlighted fields.',
        variant: 'destructive',
        duration: 2000,
      });
      focusFirstInvalid();
      return;
    }

    try {
      setIsSubmitting(true);

      const vitalData = {
        patient_id: formData.patient_id,
        systolic_bp: parseInt(formData.systolic_bp) || 0,
        diastolic_bp: parseInt(formData.diastolic_bp) || 0,
        heart_rate: parseInt(formData.heart_rate) || 0,
        temperature: parseFloat(formData.temperature) || 0,
        respiratory_rate: parseInt(formData.respiratory_rate) || 0,
        spo2: parseInt(formData.spo2) || 0,
        weight: parseFloat(formData.weight) || 0,
        height: parseFloat(formData.height) || 0,
        pain_level: parseInt(formData.pain_level) || 0,
        chief_complaint: formData.chief_complaint,
        captured_at: new Date().toISOString(),
      };

      queueAction('create', 'vitals', vitalData as Record<string, unknown>);

      toast({
        title: 'Vitals waiting to sync',
        description: isOnline
          ? 'Kept on this device until the server accepts them.'
          : 'They sync when the connection returns.',
        duration: 2000,
      });

      if (onSubmit) onSubmit(vitalData);

      // Reset form
      setFormData({
        patient_id: '',
        systolic_bp: '',
        diastolic_bp: '',
        heart_rate: '',
        temperature: '',
        respiratory_rate: '',
        spo2: '',
        weight: '',
        height: '',
        pain_level: '',
        chief_complaint: '',
      });

      onClose();
    } catch (error) {
      console.error('Failed to record vital:', error);
      toast({
        title: 'Vitals not saved',
        description: 'Try again.',
        variant: 'destructive',
        duration: 3000,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Quick vitals entry</DialogTitle>
          <DialogDescription>
            {isOnline
              ? 'Numbers only, for a round. Vitals stay on this device until the server accepts them.'
              : 'You are offline. Vitals stay on this device and sync when the connection returns.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="quick-patient-id">Patient ID *</Label>
            <Input
              id="quick-patient-id"
              value={formData.patient_id}
              onChange={(e) => handleInputChange('patient_id', e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="identifier"
              aria-required="true"
              aria-invalid={errors.patient_id ? true : undefined}
              aria-describedby={errors.patient_id ? 'quick-patient-id-error' : undefined}
            />
            {errors.patient_id && (
              <p id="quick-patient-id-error" className="text-sm text-destructive">
                {errors.patient_id}
              </p>
            )}
          </div>

          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Normal ranges are for adults.</p>
            <div className="grid grid-cols-1 gap-4 min-[360px]:grid-cols-2 sm:grid-cols-3">
              {VITAL_FIELDS.map(({ field, vital }) => (
                <VitalField
                  key={field}
                  id={`quick-${field}`}
                  vital={vital}
                  value={formData[field]}
                  onValueChange={(value) => handleInputChange(field, value)}
                  error={errors[field] || undefined}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="quick-chief-complaint">Chief complaint (optional)</Label>
            <Input
              id="quick-chief-complaint"
              value={formData.chief_complaint}
              onChange={(e) => handleInputChange('chief_complaint', e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Keep on this device to sync
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
