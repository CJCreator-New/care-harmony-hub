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
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { focusFirstInvalid } from './focusFirstInvalid';

interface ChiefComplaintModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientName: string;
  onComplete: (data: {
    complaint: string;
    duration: string;
    severity: string;
    notes: string;
  }) => void;
  isLoading?: boolean;
}

export function ChiefComplaintModal({
  open,
  onOpenChange,
  patientName,
  onComplete,
  isLoading = false,
}: ChiefComplaintModalProps) {
  const [complaint, setComplaint] = useState('');
  const [duration, setDuration] = useState('');
  const [severity, setSeverity] = useState('');
  const [notes, setNotes] = useState('');
  const [showError, setShowError] = useState(false);

  const handleSubmit = () => {
    if (!complaint.trim()) {
      setShowError(true);
      toast.error('Record the chief complaint');
      focusFirstInvalid();
      return;
    }
    onComplete({
      complaint: complaint.trim(),
      duration: duration.trim(),
      severity,
      notes: notes.trim(),
    });
    setComplaint('');
    setDuration('');
    setSeverity('');
    setNotes('');
    setShowError(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record chief complaint</DialogTitle>
          <DialogDescription>Use the words {patientName} uses.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="complaint-text">Chief complaint *</Label>
            <Textarea
              id="complaint-text"
              value={complaint}
              onChange={(e) => setComplaint(e.target.value)}
              rows={3}
              aria-required="true"
              aria-invalid={(showError && !complaint.trim()) || undefined}
              aria-describedby="complaint-text-error"
            />
            {showError && !complaint.trim() && (
              <p id="complaint-text-error" className="text-sm text-destructive">
                Record the chief complaint.
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="complaint-duration">How long</Label>
              <Input
                id="complaint-duration"
                placeholder="3 days"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="complaint-severity">Severity</Label>
              <Select value={severity} onValueChange={setSeverity}>
                <SelectTrigger id="complaint-severity">
                  <SelectValue placeholder="Choose severity" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mild">Mild</SelectItem>
                  <SelectItem value="moderate">Moderate</SelectItem>
                  <SelectItem value="severe">Severe</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="complaint-notes">Associated symptoms, triggers or notes</Label>
            <Textarea
              id="complaint-notes"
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
            Record complaint
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
