import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { DoseSummary } from './DoseSummary';
import { WITHHOLDING_REASONS } from '@/lib/clinical/medicationAdministrationRules';
import { toast } from 'sonner';

export interface DoseWithholdingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prescription: any;
  patient: any;
  onWithhold: (data: {
    prescriptionId: string;
    patientId: string;
    medicationName: string;
    status: 'withheld' | 'refused';
    reasonCode: string;
    reasonLabel: string;
    clinicalNotes: string;
    alertDoctor: boolean;
  }) => Promise<void>;
  isLoading?: boolean;
}

export function DoseWithholdingModal({
  open,
  onOpenChange,
  prescription,
  patient,
  onWithhold,
  isLoading = false,
}: DoseWithholdingModalProps) {
  const [withholdType, setWithholdType] = useState<'withheld' | 'refused'>('withheld');
  const [reasonCode, setReasonCode] = useState('vitals_out_of_range');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [alertDoctor, setAlertDoctor] = useState(true);

  useEffect(() => {
    if (open) {
      setWithholdType('withheld');
      setReasonCode('vitals_out_of_range');
      setClinicalNotes('');
      setAlertDoctor(true);
    }
  }, [open]);

  if (!prescription || !patient) return null;

  const currentReason = WITHHOLDING_REASONS.find((r) => r.code === reasonCode);

  const handleSubmit = async () => {
    if (clinicalNotes.trim().length < 5) {
      toast.error('Document specific clinical rationale for withholding or refusal (min 5 chars).');
      return;
    }

    await onWithhold({
      prescriptionId: prescription.id,
      patientId: patient.id,
      medicationName: prescription.medication_name,
      status: withholdType,
      reasonCode,
      reasonLabel: currentReason?.label || reasonCode,
      clinicalNotes: clinicalNotes.trim(),
      alertDoctor,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record a dose not given</DialogTitle>
          <DialogDescription>
            Say why the scheduled dose was held or refused, so the doctor can act on it.
          </DialogDescription>
        </DialogHeader>

        <DoseSummary
          patient={patient}
          medicationName={prescription.medication_name}
          dosage={prescription.dosage}
          frequency={prescription.frequency}
        />

        <div className="space-y-2">
          <p className="text-sm font-medium">What happened *</p>
          <SegmentedControl
            label="What happened"
            value={withholdType}
            onValueChange={setWithholdType}
            options={[
              { value: 'withheld', label: 'Clinical hold' },
              { value: 'refused', label: 'Patient refused' },
            ]}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="withhold-reason">Reason *</Label>
          <Select value={reasonCode} onValueChange={setReasonCode}>
            <SelectTrigger
              id="withhold-reason"
              className="h-auto min-h-9 text-left touch:min-h-11 [&>span]:line-clamp-none [&>span]:whitespace-normal"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WITHHOLDING_REASONS.map((r) => (
                <SelectItem key={r.code} value={r.code}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="withhold-notes">Clinical observations and context *</Label>
          <Textarea
            id="withhold-notes"
            value={clinicalNotes}
            onChange={(e) => setClinicalNotes(e.target.value)}
            rows={3}
            aria-required="true"
            aria-describedby="withhold-notes-hint"
          />
          <p id="withhold-notes-hint" className="text-sm text-muted-foreground">
            At least 5 characters. For example: SBP was 84/52 mmHg before the lisinopril dose, no
            symptoms.
          </p>
        </div>

        <div className="flex items-start gap-3 rounded-xl border p-4">
          <Checkbox
            id="alert-prescriber"
            checked={alertDoctor}
            onCheckedChange={(c) => setAlertDoctor(Boolean(c))}
            aria-describedby="alert-prescriber-hint"
            className="mt-0.5"
          />
          <div className="space-y-0.5">
            <label htmlFor="alert-prescriber" className="cursor-pointer text-sm font-medium">
              Alert attending physician of missed or held dose
            </label>
            <p id="alert-prescriber-hint" className="text-sm text-muted-foreground">
              Flags the held dose in the doctor's rounding queue so therapeutic alternatives can be
              ordered if needed.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleSubmit}
            loading={isLoading}
            disabled={clinicalNotes.trim().length < 5}
          >
            Record {withholdType === 'refused' ? 'patient refusal' : 'clinical hold'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
