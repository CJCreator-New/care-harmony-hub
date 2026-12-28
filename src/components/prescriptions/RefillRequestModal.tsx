import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useCreateRefillRequest } from '@/hooks/useRefillRequests';

interface RefillRequestModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prescription: {
    id: string;
    patient_id: string;
    hospital_id: string;
    items?: Array<{
      medication_name: string;
      dosage: string;
    }>;
  };
}

export function RefillRequestModal({ open, onOpenChange, prescription }: RefillRequestModalProps) {
  const [reason, setReason] = useState('');
  const createRefillRequest = useCreateRefillRequest();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // The hook reports a failure. The form then stays open with the reason still in it.
    createRefillRequest.mutate(
      { prescription_id: prescription.id, reason: reason || undefined },
      {
        onSuccess: () => {
          setReason('');
          onOpenChange(false);
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Request a refill</DialogTitle>
          <DialogDescription>
            This request covers every medicine on the prescription.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <ul aria-label="Medicines on this prescription" className="divide-y border-y text-sm">
            {prescription.items?.map((item) => (
              <li key={`${item.medication_name}-${item.dosage}`} className="py-2">
                <span className="font-medium">{item.medication_name}</span>{' '}
                <span className="text-muted-foreground">{item.dosage}</span>
              </li>
            ))}
          </ul>

          <div className="space-y-1.5">
            <Label htmlFor="reason">Reason for refill (optional)</Label>
            <Textarea
              id="reason"
              placeholder="For example: I have three days left"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              data-autofocus="true"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createRefillRequest.isPending}>
              Send request
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
