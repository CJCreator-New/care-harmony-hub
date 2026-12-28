import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface AmendmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  patientName?: string;
  /** Still passed by the pharmacy queue. The prescription is changed on the doctor's side. */
  prescriptionId?: string;
  items?: unknown[];
  onAmendmentSuccess?: () => void;
}

/**
 * Only the doctor changes a prescription, in `AnswerPharmacistDialog` on their dashboard. This
 * tells the pharmacist the way there, until the pharmacy queue no longer offers "Amend".
 */
export function AmendmentModal({ isOpen, onClose, patientName }: AmendmentModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ask the doctor to change it</DialogTitle>
          <DialogDescription>
            {`Only the doctor can change this prescription${patientName ? ` for ${patientName}` : ''}. Send a question. It appears on the doctor's dashboard, and the prescription comes back to your list with the answer.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
