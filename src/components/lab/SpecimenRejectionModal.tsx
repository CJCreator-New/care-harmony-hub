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
import { LabOrderSummary } from './LabOrderSummary';
import { toast } from 'sonner';

export interface SpecimenRejectionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: any;
  onRejectSpecimen: (data: {
    orderId: string;
    reasonCode: string;
    reasonLabel: string;
    clinicalNotes: string;
    dispatchRedraw: boolean;
    redrawPriority: 'urgent' | 'high' | 'normal';
  }) => Promise<void>;
  isLoading?: boolean;
}

export const REJECTION_REASONS = [
  {
    code: 'gross_hemolysis',
    label: 'Gross Hemolysis (Free hemoglobin invalidates K+, AST, LDH, Coag)',
    recommendedContainer: 'Gentle Venipuncture Redraw',
  },
  {
    code: 'clotted_specimen',
    label: 'Clotted Specimen (Micro-clots in EDTA / Citrate invalidate counts)',
    recommendedContainer: 'Prompt Inversion Redraw',
  },
  {
    code: 'quantity_not_sufficient',
    label: 'Quantity Not Sufficient (QNS) for analytical assay volume',
    recommendedContainer: 'Full Draw Required',
  },
  {
    code: 'wrong_container',
    label: 'Incorrect Tube / Anticoagulant additive (e.g. EDTA vs Heparin)',
    recommendedContainer: 'Correct Tube Redraw',
  },
  {
    code: 'unlabeled_or_mismatched',
    label: 'Specimen Unlabeled or 2-Identifier Mismatch',
    recommendedContainer: 'Mandatory Patient Re-identification Redraw',
  },
  {
    code: 'iv_fluid_contamination',
    label: 'Specimen Contaminated / Diluted by IV Line Infusion',
    recommendedContainer: 'Opposite Limb Venipuncture Redraw',
  },
  {
    code: 'other',
    label: 'Other Pre-Analytical Laboratory Rejection Reason',
    recommendedContainer: 'Standard Redraw',
  },
];

export function SpecimenRejectionModal({
  open,
  onOpenChange,
  order,
  onRejectSpecimen,
  isLoading = false,
}: SpecimenRejectionModalProps) {
  const [reasonCode, setReasonCode] = useState('gross_hemolysis');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [dispatchRedraw, setDispatchRedraw] = useState(true);
  const [redrawPriority, setRedrawPriority] = useState<'urgent' | 'high' | 'normal'>('urgent');

  if (!order) return null;

  const currentReason = REJECTION_REASONS.find((r) => r.code === reasonCode);

  const handleSubmit = async () => {
    if (!reasonCode) {
      toast.error('Select a specimen rejection reason.');
      return;
    }
    if (reasonCode === 'other' && clinicalNotes.trim().length < 5) {
      toast.error('Provide specific rejection notes for this non-standard rejection.');
      return;
    }

    await onRejectSpecimen({
      orderId: order.id,
      reasonCode,
      reasonLabel: currentReason?.label || reasonCode,
      clinicalNotes: clinicalNotes.trim(),
      dispatchRedraw,
      redrawPriority,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reject sample</DialogTitle>
          <DialogDescription>
            The reason is saved with the order. A redraw order can be sent to nursing and phlebotomy
            at the same time.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <LabOrderSummary order={order}>
            <p className="text-muted-foreground">
              Accession{' '}
              <span className="identifier break-all">
                {order.results?.accession?.barcode || order.id.slice(0, 8)}
              </span>
            </p>
          </LabOrderSummary>

          <div className="space-y-2">
            <Label htmlFor="rejection-reason">Rejection reason *</Label>
            <Select value={reasonCode} onValueChange={setReasonCode}>
              <SelectTrigger
                id="rejection-reason"
                className="h-auto min-h-9 py-1.5 touch:h-auto touch:min-h-11 [&>span]:line-clamp-none"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-w-[calc(100vw-3rem)]">
                {REJECTION_REASONS.map((r) => (
                  <SelectItem key={r.code} value={r.code}>
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="rejection-notes">
              Observations and guidance for phlebotomy{reasonCode === 'other' && ' *'}
            </Label>
            <Textarea
              id="rejection-notes"
              value={clinicalNotes}
              onChange={(e) => setClinicalNotes(e.target.value)}
              aria-required={reasonCode === 'other'}
              placeholder="Visual index 3+ hemolysis after centrifugation. Recollect from right arm without prolonged tourniquet."
              rows={3}
            />
          </div>

          <div className="space-y-3 border-t pt-4">
            <div className="flex items-start gap-3">
              <Checkbox
                id="dispatch-redraw"
                checked={dispatchRedraw}
                onCheckedChange={(c) => setDispatchRedraw(Boolean(c))}
                aria-describedby="dispatch-redraw-hint"
                className="mt-0.5"
              />
              <div>
                <Label htmlFor="dispatch-redraw">Send a redraw order</Label>
                <p id="dispatch-redraw-hint" className="text-sm text-muted-foreground">
                  Creates an immediate replacement collection order and sends an urgent redraw
                  notification to the nursing unit.
                </p>
              </div>
            </div>

            {dispatchRedraw && (
              <div className="flex flex-wrap items-center gap-3 pl-7">
                <span className="text-sm font-medium">Redraw priority</span>
                <SegmentedControl
                  label="Redraw priority"
                  value={redrawPriority}
                  onValueChange={setRedrawPriority}
                  options={[
                    { value: 'urgent', label: 'Urgent' },
                    { value: 'high', label: 'High' },
                    { value: 'normal', label: 'Normal' },
                  ]}
                />
              </div>
            )}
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
          <Button type="button" variant="destructive" onClick={handleSubmit} loading={isLoading}>
            Reject sample
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
