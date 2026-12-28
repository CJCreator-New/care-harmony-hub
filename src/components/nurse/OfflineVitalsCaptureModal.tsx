import { useState, useCallback } from 'react';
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
import { Textarea } from '@/components/ui/textarea';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { useToast } from '@/hooks/use-toast';
import { WifiOff } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { focusFirstInvalid } from './focusFirstInvalid';
import { VitalField } from './VitalField';

const VITAL_FIELDS = [
  { field: 'systolic', vital: 'bloodPressureSystolic' },
  { field: 'diastolic', vital: 'bloodPressureDiastolic' },
  { field: 'spO2', vital: 'oxygenSaturation' },
  { field: 'temperature', vital: 'temperature' },
  { field: 'respiratoryRate', vital: 'respiratoryRate' },
  { field: 'painLevel', vital: 'painScale' },
  { field: 'weight', vital: 'weightKg' },
  { field: 'height', vital: 'heightCm' },
] as const;

interface OfflineVitalsFormData {
  patientId: string;
  systolic: string;
  diastolic: string;
  temperature: string;
  respiratoryRate: string;
  spO2: string;
  weight: string;
  height: string;
  painLevel: string;
  chiefComplaint: string;
  capturedAt: string;
}

interface OfflineVitalsCaptureModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onVitalsCaptured?: () => void;
}

const VITALS_RANGES = {
  systolic: { min: 40, max: 250, unit: 'mmHg' },
  diastolic: { min: 20, max: 160, unit: 'mmHg' },
  temperature: { min: 35, max: 42, unit: '°C' },
  respiratoryRate: { min: 8, max: 50, unit: 'breaths/min' },
  spO2: { min: 50, max: 100, unit: '%' },
  weight: { min: 1, max: 300, unit: 'kg' },
  height: { min: 30, max: 250, unit: 'cm' },
  painLevel: { min: 0, max: 10, unit: '' },
};

export function OfflineVitalsCaptureModal({
  open,
  onOpenChange,
  onVitalsCaptured,
}: OfflineVitalsCaptureModalProps) {
  const { queueAction, isOnline } = useOfflineSync();
  const { toast } = useToast();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formData, setFormData] = useState<OfflineVitalsFormData>({
    patientId: '',
    systolic: '',
    diastolic: '',
    temperature: '',
    respiratoryRate: '',
    spO2: '',
    weight: '',
    height: '',
    painLevel: '',
    chiefComplaint: '',
    capturedAt: new Date().toISOString(),
  });

  const validateField = (name: string, value: string): string => {
    if (!value && name !== 'chiefComplaint') {
      return name === 'patientId' ? 'Enter the patient ID' : 'Enter a value';
    }

    if (name === 'patientId' && !value.match(/^[a-zA-Z0-9-]+$/)) {
      return 'Use letters, numbers and hyphens only';
    }

    const range = VITALS_RANGES[name as keyof typeof VITALS_RANGES];
    if (range && value) {
      const numValue = parseFloat(value);
      if (isNaN(numValue)) {
        return 'Enter a number';
      }
      if (numValue < range.min || numValue > range.max) {
        return `Enter a value from ${range.min} to ${range.max} ${range.unit}`.trim();
      }
    }

    return '';
  };

  const handleInputChange = (name: keyof OfflineVitalsFormData, value: string) => {
    setFormData((prev) => ({ ...prev, [name]: value }));

    // Clear error when user starts typing
    if (errors[name]) {
      setErrors((prev) => {
        const updated = { ...prev };
        delete updated[name];
        return updated;
      });
    }
  };

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();

      // Validate all required fields
      const newErrors: Record<string, string> = {};
      const requiredFields = [
        'patientId',
        'systolic',
        'diastolic',
        'temperature',
        'respiratoryRate',
        'spO2',
        'weight',
        'height',
        'painLevel',
      ];

      requiredFields.forEach((field) => {
        const error = validateField(field, formData[field as keyof OfflineVitalsFormData]);
        if (error) newErrors[field] = error;
      });

      if (Object.keys(newErrors).length > 0) {
        setErrors(newErrors);
        toast({
          title: 'Vitals not saved',
          description: 'Correct the highlighted fields.',
          variant: 'destructive',
        });
        focusFirstInvalid();
        return;
      }

      try {
        // Queue the vitals as an offline action
        queueAction('create', 'vital_signs', {
          patient_id: formData.patientId,
          systolic_bp: parseInt(formData.systolic),
          diastolic_bp: parseInt(formData.diastolic),
          temperature: parseFloat(formData.temperature),
          respiratory_rate: parseInt(formData.respiratoryRate),
          spo2: parseInt(formData.spO2),
          weight: parseFloat(formData.weight),
          height: parseInt(formData.height),
          pain_level: parseInt(formData.painLevel),
          chief_complaint: formData.chiefComplaint || null,
          captured_at: new Date().toISOString(),
          is_offline_capture: true,
        });

        toast({
          title: 'Vitals waiting to sync',
          description: isOnline
            ? 'Kept on this device until the server accepts them.'
            : 'They sync when the connection returns.',
        });

        // Reset form
        setFormData({
          patientId: '',
          systolic: '',
          diastolic: '',
          temperature: '',
          respiratoryRate: '',
          spO2: '',
          weight: '',
          height: '',
          painLevel: '',
          chiefComplaint: '',
          capturedAt: new Date().toISOString(),
        });
        setErrors({});
        onOpenChange(false);
        onVitalsCaptured?.();
      } catch (error) {
        toast({
          title: 'Vitals not saved',
          description: error instanceof Error ? error.message : 'Try again.',
          variant: 'destructive',
        });
      }
    },
    [formData, queueAction, isOnline, toast, onOpenChange, onVitalsCaptured]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Offline vitals entry</DialogTitle>
          <DialogDescription>
            {isOnline
              ? 'Vitals stay on this device until the server accepts them. Every reading is required.'
              : 'Every reading is required.'}
          </DialogDescription>
        </DialogHeader>

        {!isOnline && (
          <Alert variant="warning">
            <WifiOff />
            <AlertDescription>
              You are offline. Vitals stay on this device and sync when the connection returns.
            </AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="patientId">Patient ID *</Label>
            <Input
              id="patientId"
              name="patientId"
              value={formData.patientId}
              onChange={(e) => handleInputChange('patientId', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="identifier"
              aria-required="true"
              aria-invalid={errors.patientId ? true : undefined}
              aria-describedby={errors.patientId ? 'patientId-error' : undefined}
            />
            {errors.patientId && (
              <p id="patientId-error" className="text-sm text-destructive">
                {errors.patientId}
              </p>
            )}
          </div>

          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Normal ranges are for adults.</p>
            <div className="grid grid-cols-1 gap-4 min-[360px]:grid-cols-2 sm:grid-cols-3">
              {VITAL_FIELDS.map(({ field, vital }) => (
                <VitalField
                  key={field}
                  id={field}
                  vital={vital}
                  required
                  value={formData[field]}
                  onValueChange={(value) => handleInputChange(field, value)}
                  error={errors[field]}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="chiefComplaint">Chief complaint (optional)</Label>
            <Textarea
              id="chiefComplaint"
              value={formData.chiefComplaint}
              onChange={(e) => handleInputChange('chiefComplaint', e.target.value)}
              rows={3}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Keep on this device to sync</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
