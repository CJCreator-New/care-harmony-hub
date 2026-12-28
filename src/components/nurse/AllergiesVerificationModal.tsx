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

interface AllergiesVerificationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientName: string;
  onComplete: (data: { hasAllergies: boolean; allergies: string; notes: string }) => void;
  isLoading?: boolean;
}

export function AllergiesVerificationModal({
  open,
  onOpenChange,
  patientName,
  onComplete,
  isLoading = false,
}: AllergiesVerificationModalProps) {
  const [hasAllergies, setHasAllergies] = useState(false);
  const [allergies, setAllergies] = useState('');
  const [notes, setNotes] = useState('');
  const [showError, setShowError] = useState(false);

  const handleSubmit = () => {
    if (hasAllergies && !allergies.trim()) {
      setShowError(true);
      toast.error('List the allergies');
      focusFirstInvalid();
      return;
    }
    onComplete({ hasAllergies, allergies: allergies.trim(), notes: notes.trim() });
    setHasAllergies(false);
    setAllergies('');
    setNotes('');
    setShowError(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Verify allergies</DialogTitle>
          <DialogDescription>
            Ask {patientName} directly, then record what they say.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label
            htmlFor="hasAllergies"
            className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"
          >
            <Checkbox
              id="hasAllergies"
              checked={hasAllergies}
              onCheckedChange={(checked) => setHasAllergies(checked === true)}
            />
            Patient has known allergies
          </label>

          {hasAllergies && (
            <div className="space-y-2">
              <Label htmlFor="verified-allergies">Allergies *</Label>
              <Textarea
                id="verified-allergies"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                rows={3}
                aria-required="true"
                aria-invalid={(showError && !allergies.trim()) || undefined}
                aria-describedby="verified-allergies-note"
              />
              <p
                id="verified-allergies-note"
                className={
                  showError && !allergies.trim()
                    ? 'text-sm text-destructive'
                    : 'text-sm text-muted-foreground'
                }
              >
                List all known allergies: medications, food, environmental.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="allergy-notes">Notes</Label>
            <Textarea
              id="allergy-notes"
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
            Verify allergies
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
