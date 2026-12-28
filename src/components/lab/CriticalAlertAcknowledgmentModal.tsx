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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LabOrderSummary } from './LabOrderSummary';
import { toast } from 'sonner';

export interface CriticalAlertAcknowledgmentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: any;
  alert?: any;
  onAcknowledge: (data: {
    orderId: string;
    alertId?: string;
    clinicianName: string;
    clinicianRole: string;
    communicationChannel: string;
    verbalReadBackConfirmed: boolean;
    notes?: string;
  }) => Promise<void>;
  isLoading?: boolean;
}

export function CriticalAlertAcknowledgmentModal({
  open,
  onOpenChange,
  order,
  alert,
  onAcknowledge,
  isLoading = false,
}: CriticalAlertAcknowledgmentModalProps) {
  const [clinicianName, setClinicianName] = useState('');
  const [clinicianRole, setClinicianRole] = useState('Attending Physician');
  const [communicationChannel, setCommunicationChannel] = useState('Direct Telephone');
  const [verbalReadBackConfirmed, setVerbalReadBackConfirmed] = useState(false);
  const [notes, setNotes] = useState('');

  if (!order) return null;

  const handleSubmit = async () => {
    if (!clinicianName.trim()) {
      toast.error('Enter the name of the clinician who received and confirmed the result.');
      return;
    }
    if (!verbalReadBackConfirmed) {
      toast.error(
        'CLIA protocol requires verification that the clinician completed an accurate verbal read-back.'
      );
      return;
    }

    await onAcknowledge({
      orderId: order.id,
      alertId: alert?.id,
      clinicianName: clinicianName.trim(),
      clinicianRole,
      communicationChannel,
      verbalReadBackConfirmed: true,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Closed-loop critical value read-back</DialogTitle>
          <DialogDescription>
            Document mandatory verbal or digital read-back from the licensed caregiver to satisfy
            CLIA / CAP closed-loop communication requirements.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <LabOrderSummary order={order}>
            <p className="flex flex-wrap items-center gap-2 pt-1">
              <Badge variant="emergency">Critical value</Badge>
              <span className="min-w-0 font-medium text-destructive">
                {order.result_notes?.slice(0, 140) ||
                  'Critical parameter breach requiring immediate clinical intervention.'}
              </span>
            </p>
          </LabOrderSummary>

          <div className="space-y-2">
            <Label htmlFor="clinician-name">Receiving clinician name *</Label>
            <Input
              id="clinician-name"
              value={clinicianName}
              onChange={(e) => setClinicianName(e.target.value)}
              placeholder="Dr. Ananya Iyer"
              autoComplete="off"
              aria-required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="clinician-role">Clinician role *</Label>
              <Select value={clinicianRole} onValueChange={setClinicianRole}>
                <SelectTrigger id="clinician-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Attending Physician">Attending Physician</SelectItem>
                  <SelectItem value="Fellow / Specialist">Fellow / Specialist</SelectItem>
                  <SelectItem value="Resident Physician">Resident Physician</SelectItem>
                  <SelectItem value="Primary Care Nurse (RN)">Primary Care Nurse (RN)</SelectItem>
                  <SelectItem value="Charge Nurse">Charge Nurse</SelectItem>
                  <SelectItem value="Rapid Response Team">Rapid Response Team</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="communication-method">Communication method *</Label>
              <Select value={communicationChannel} onValueChange={setCommunicationChannel}>
                <SelectTrigger id="communication-method">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Direct Telephone">Direct Telephone</SelectItem>
                  <SelectItem value="In-Person Clinical Handoff">
                    In-Person Clinical Handoff
                  </SelectItem>
                  <SelectItem value="Stat Critical Pager Call-Back">
                    Stat Critical Pager Call-Back
                  </SelectItem>
                  <SelectItem value="Hospital Secure EMR Messaging">
                    Hospital Secure EMR Messaging
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg border border-border-strong p-3">
            <Checkbox
              id="read-back-check"
              checked={verbalReadBackConfirmed}
              onCheckedChange={(c) => setVerbalReadBackConfirmed(Boolean(c))}
              aria-describedby="read-back-certify"
              className="mt-0.5"
            />
            <div className="space-y-1">
              <Label htmlFor="read-back-check" className="font-semibold">
                Mandatory Verbal Read-Back Confirmed
              </Label>
              <p id="read-back-certify" className="text-sm">
                I certify that the clinician stated and verified: (1) Patient Name & Identifier, (2)
                Test Name, and (3) Exact numeric panic values and units.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="readback-notes">Clinical action taken / communication remarks</Label>
            <Textarea
              id="readback-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Attending notified, insulin drip ordered, repeat metabolic panel in 2 hours."
              rows={2}
            />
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
            onClick={handleSubmit}
            disabled={!verbalReadBackConfirmed || !clinicianName.trim()}
            loading={isLoading}
          >
            Confirm verbal read-back & close SLA
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
