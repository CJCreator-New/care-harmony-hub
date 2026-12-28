import { useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';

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
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLog } from '@/hooks/useActivityLog';
import { useUpdateConsultation, type Consultation } from '@/hooks/useConsultations';

interface AddendumDialogProps {
  consultation: Consultation;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Adds to a completed note. The original text stays above it, unchanged. */
export function AddendumDialog({ consultation, open, onOpenChange }: AddendumDialogProps) {
  const { profile } = useAuth();
  const { mutateAsync: update, isPending } = useUpdateConsultation();
  const { logActivity } = useActivityLog();
  const [text, setText] = useState('');
  const [reason, setReason] = useState('');
  const signer = `Dr. ${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim();

  const sign = async () => {
    const now = new Date();
    const lines = [
      `--- SIGNED CLINICAL ADDENDUM (${format(now, 'd MMM yyyy, HH:mm')}) ---`,
      `Signed by: ${signer}`,
      reason.trim() && `Reason: ${reason.trim()}`,
      text.trim(),
      '--- END ADDENDUM ---',
    ].filter(Boolean);
    try {
      await update({
        id: consultation.id,
        clinical_notes: [consultation.clinical_notes, lines.join('\n')]
          .filter(Boolean)
          .join('\n\n'),
      });
    } catch {
      return; // The hook has said why. The text stays here for another try.
    }
    void logActivity({
      actionType: 'consultation_addendum',
      entityType: 'consultation',
      entityId: consultation.id,
      details: { timestamp: now.toISOString(), doctor_name: signer, rationale: reason },
    });
    toast.success('Addendum added to the note');
    setText('');
    setReason('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add signed addendum</DialogTitle>
          <DialogDescription>
            This visit is complete. What you add goes below the note with your name and the time.
            The original text does not change.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Signed by {signer}</p>
          <div className="space-y-2">
            <Label htmlFor="addendum-text">What to add *</Label>
            <Textarea
              id="addendum-text"
              rows={5}
              required
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="addendum-reason">Why</Label>
            <Input
              id="addendum-reason"
              placeholder="For example, a result came in after the visit"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={sign} loading={isPending} disabled={!text.trim()}>
            Sign and add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
