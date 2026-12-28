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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Clock } from 'lucide-react';
import { DoseSummary } from './DoseSummary';
import { toast } from 'sonner';

export interface PRNAdministrationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prescription: any;
  patient: any;
  onAdministerPRN: (data: {
    prescriptionId: string;
    patientId: string;
    medicationName: string;
    dosage: string;
    route: string;
    indication: string;
    baselineScore: string;
    notes?: string;
  }) => Promise<void>;
  isLoading?: boolean;
}

export function PRNAdministrationModal({
  open,
  onOpenChange,
  prescription,
  patient,
  onAdministerPRN,
  isLoading = false,
}: PRNAdministrationModalProps) {
  const [indication, setIndication] = useState('Acute Pain');
  const [baselineScore, setBaselineScore] = useState('7');
  const [route, setRoute] = useState('Oral');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open && prescription) {
      const name = (prescription.medication_name || '').toLowerCase();
      if (
        name.includes('ondansetron') ||
        name.includes('metoclopramide') ||
        name.includes('zofran')
      ) {
        setIndication('Nausea / Vomiting');
        setBaselineScore('Moderate');
      } else if (
        name.includes('paracetamol') ||
        name.includes('acetaminophen') ||
        name.includes('tylenol')
      ) {
        setIndication('Fever / Pain');
        setBaselineScore('6');
      } else if (name.includes('albuterol') || name.includes('salbutamol')) {
        setIndication('Shortness of Breath / Wheezing');
        setBaselineScore('Dyspnea Grade 2');
      } else {
        setIndication('Acute Pain');
        setBaselineScore('7');
      }
      setRoute('Oral');
      setNotes('');
    }
  }, [open, prescription]);

  if (!prescription || !patient) return null;

  const handleSubmit = async () => {
    if (!baselineScore.trim()) {
      toast.error('Record the patient pre-administration baseline symptom score.');
      return;
    }

    await onAdministerPRN({
      prescriptionId: prescription.id,
      patientId: patient.id,
      medicationName: prescription.medication_name,
      dosage: prescription.dosage,
      route,
      indication,
      baselineScore,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Give PRN (as-needed) dose</DialogTitle>
          <DialogDescription>
            Record why it is needed and how severe the symptom is before the dose.
          </DialogDescription>
        </DialogHeader>

        <DoseSummary
          patient={patient}
          medicationName={prescription.medication_name}
          dosage={prescription.dosage}
          frequency={prescription.frequency}
          badge={<Badge variant="secondary">PRN dose</Badge>}
        >
          {prescription.instructions && (
            <p className="break-words text-sm">{prescription.instructions}</p>
          )}
        </DoseSummary>

        <div className="space-y-2">
          <Label htmlFor="prn-indication">Clinical indication *</Label>
          <Select value={indication} onValueChange={setIndication}>
            <SelectTrigger id="prn-indication">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Acute Pain">Acute Pain (Breakthrough)</SelectItem>
              <SelectItem value="Chronic Pain Flare">Chronic Pain Flare</SelectItem>
              {/* The default for paracetamol. Without this item the field looked empty. */}
              <SelectItem value="Fever / Pain">Fever / Pain</SelectItem>
              <SelectItem value="Nausea / Vomiting">Nausea / Emesis</SelectItem>
              <SelectItem value="Fever / Hyperthermia">Fever / Temperature Spike</SelectItem>
              <SelectItem value="Shortness of Breath / Wheezing">Dyspnea / Bronchospasm</SelectItem>
              <SelectItem value="Acute Anxiety / Agitation">Acute Anxiety / Agitation</SelectItem>
              <SelectItem value="Insomnia">Insomnia / Sleep Disturbance</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="baseline-score">Symptom score before the dose *</Label>
          <Input
            id="baseline-score"
            value={baselineScore}
            onChange={(e) => setBaselineScore(e.target.value)}
            aria-required="true"
            aria-describedby="baseline-score-hint"
          />
          <p id="baseline-score-hint" className="text-sm text-muted-foreground">
            Check the suggested score with the patient. For example: pain 8/10 (severe), or temp
            38.5 °C.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="prn-route">Route</Label>
          <Select value={route} onValueChange={setRoute}>
            <SelectTrigger id="prn-route">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Oral">Oral (PO)</SelectItem>
              <SelectItem value="Intravenous (IV Push)">Intravenous (IV Push)</SelectItem>
              <SelectItem value="Subcutaneous (SubQ)">Subcutaneous (SubQ)</SelectItem>
              <SelectItem value="Intramuscular (IM)">Intramuscular (IM)</SelectItem>
              <SelectItem value="Sublingual">Sublingual</SelectItem>
              <SelectItem value="Inhalation">Inhalation</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="prn-notes">Clinical remarks</Label>
          <Textarea
            id="prn-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
        </div>

        <Alert role="note">
          <Clock className="text-muted-foreground" />
          <AlertDescription>
            <strong>Closed-loop reassessment scheduled:</strong> An outcome evaluation reminder will
            prompt you in 45 minutes to document post-dose pain/symptom relief.
          </AlertDescription>
        </Alert>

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
            onClick={handleSubmit}
            loading={isLoading}
            disabled={!baselineScore.trim()}
          >
            Sign and administer PRN dose
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
