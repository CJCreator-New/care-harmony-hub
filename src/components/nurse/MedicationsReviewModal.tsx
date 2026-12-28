import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import { focusFirstInvalid } from './focusFirstInvalid';

interface MedicationsReviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientName: string;
  onComplete: (data: { hasMedications: boolean; medications: string; notes: string }) => void;
  isLoading?: boolean;
}

export function MedicationsReviewModal({
  open,
  onOpenChange,
  patientName,
  onComplete,
  isLoading = false,
}: MedicationsReviewModalProps) {
  const [hasMedications, setHasMedications] = useState(false);
  const [medications, setMedications] = useState('');
  const [notes, setNotes] = useState('');
  const [showError, setShowError] = useState(false);

  const handleSubmit = () => {
    if (hasMedications && !medications.trim()) {
      setShowError(true);
      toast.error('List the current medications');
      focusFirstInvalid();
      return;
    }
    onComplete({
      hasMedications,
      medications: medications.trim(),
      notes: notes.trim(),
    });
    setHasMedications(false);
    setMedications('');
    setNotes('');
    setShowError(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Review current medications</DialogTitle>
          <DialogDescription>
            Ask {patientName} what they take now, prescribed or not.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label
            htmlFor="hasMedications"
            className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"
          >
            <Checkbox
              id="hasMedications"
              checked={hasMedications}
              onCheckedChange={(checked) => setHasMedications(checked === true)}
            />
            Patient is currently taking medications
          </label>

          {hasMedications && (
            <div className="space-y-2">
              <Label htmlFor="review-medications">Current medications *</Label>
              <Textarea
                id="review-medications"
                value={medications}
                onChange={(e) => setMedications(e.target.value)}
                rows={4}
                aria-required="true"
                aria-invalid={(showError && !medications.trim()) || undefined}
                aria-describedby="review-medications-note"
              />
              <p
                id="review-medications-note"
                className={
                  showError && !medications.trim()
                    ? 'text-sm text-destructive'
                    : 'text-sm text-muted-foreground'
                }
              >
                List each one with dosage and frequency. Include prescription drugs,
                over-the-counter medications, supplements, and herbal remedies.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="review-notes">Concerns, interactions or notes</Label>
            <Textarea
              id="review-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} loading={isLoading}>
            Complete review
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
