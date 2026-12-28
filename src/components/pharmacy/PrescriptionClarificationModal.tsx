import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PrescriptionItemLines } from '@/components/pharmacy/PrescriptionSummary';

export interface PrescriptionClarificationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prescription: any;
  onClarify: (data: {
    prescriptionId: string;
    clarificationReason: string;
    category: string;
    prescriberId?: string;
    patientId?: string;
  }) => void;
  isLoading?: boolean;
}

export function PrescriptionClarificationModal({
  open,
  onOpenChange,
  prescription,
  onClarify,
  isLoading = false,
}: PrescriptionClarificationModalProps) {
  const [category, setCategory] = useState('dosage_adjustment');
  const [reason, setReason] = useState('');

  const canSubmit = reason.trim().length >= 10;

  const handleSubmit = () => {
    if (!prescription?.id || !canSubmit) return;
    onClarify({
      prescriptionId: prescription.id,
      clarificationReason: reason.trim(),
      category,
      prescriberId: prescription.prescribed_by || prescription.prescriber?.id,
      patientId: prescription.patient_id || prescription.patient?.id,
    });
    setReason('');
    onOpenChange(false);
  };

  if (!prescription) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ask the prescriber</DialogTitle>
          <DialogDescription>
            The prescription is held until it is answered, and Dr.{' '}
            {prescription.prescriber?.first_name} {prescription.prescriber?.last_name} gets an
            urgent alert with a link to amend it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2 rounded-lg border bg-muted px-4 py-3 text-sm">
            <p>
              <span className="font-semibold">
                {prescription.patient?.first_name} {prescription.patient?.last_name}
              </span>{' '}
              <span className="identifier">{prescription.patient?.mrn || 'MRN not recorded'}</span>
            </p>
            <PrescriptionItemLines items={prescription.items} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="clarification-category">Question about *</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger id="clarification-category">
                <SelectValue placeholder="Choose a category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dosage_adjustment">Dosage / Frequency Optimization</SelectItem>
                <SelectItem value="contraindicated_interaction">
                  Potential Drug-Drug Interaction
                </SelectItem>
                <SelectItem value="allergy_concern">
                  Patient Allergy / Cross-Reactivity Concern
                </SelectItem>
                <SelectItem value="renal_clearance">
                  Renal / Hepatic Clearance Adjustment
                </SelectItem>
                <SelectItem value="formulary_substitution">
                  Formulary Generic Alternative
                </SelectItem>
                <SelectItem value="duplicate_therapy">Therapeutic Duplication</SelectItem>
                <SelectItem value="other">General Clinical Question</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="clarification-notes">Question and recommendation *</Label>
            <Textarea
              id="clarification-notes"
              rows={4}
              aria-describedby="clarification-notes-hint"
              placeholder="Patient eGFR is 32 mL/min; recommended metformin reduction or substitution with linagliptin"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p id="clarification-notes-hint" className="text-xs text-muted-foreground">
              At least 10 characters.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit} loading={isLoading}>
            Send to prescriber
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
