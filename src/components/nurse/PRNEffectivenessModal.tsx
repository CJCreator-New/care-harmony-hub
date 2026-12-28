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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DoseSummary } from './DoseSummary';
import { toast } from 'sonner';

export interface PRNEffectivenessModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  administrationRecord: any;
  patient: any;
  onRecordOutcome: (data: {
    administrationId: string;
    postDoseScore: string;
    outcomeResponse: 'effective' | 'partially_effective' | 'ineffective' | 'adverse_reaction';
    outcomeNotes?: string;
  }) => Promise<void>;
  isLoading?: boolean;
}

export function PRNEffectivenessModal({
  open,
  onOpenChange,
  administrationRecord,
  patient,
  onRecordOutcome,
  isLoading = false,
}: PRNEffectivenessModalProps) {
  const [postDoseScore, setPostDoseScore] = useState('');
  const [outcomeResponse, setOutcomeResponse] = useState<
    'effective' | 'partially_effective' | 'ineffective' | 'adverse_reaction'
  >('effective');
  const [outcomeNotes, setOutcomeNotes] = useState('');

  useEffect(() => {
    if (open) {
      setPostDoseScore('');
      setOutcomeResponse('effective');
      setOutcomeNotes('');
    }
  }, [open]);

  if (!administrationRecord || !patient) return null;

  const handleSubmit = async () => {
    if (!postDoseScore.trim()) {
      toast.error('Record the post-administration symptom/pain score.');
      return;
    }

    await onRecordOutcome({
      administrationId: administrationRecord.id,
      postDoseScore: postDoseScore.trim(),
      outcomeResponse,
      outcomeNotes: outcomeNotes.trim() || undefined,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reassess PRN dose</DialogTitle>
          <DialogDescription>Record how the patient responded to the dose.</DialogDescription>
        </DialogHeader>

        <DoseSummary
          patient={patient}
          medicationName={administrationRecord.medication_name}
          dosage={administrationRecord.dosage}
        >
          {administrationRecord.notes && (
            <p className="break-words text-sm">Baseline note: {administrationRecord.notes}</p>
          )}
        </DoseSummary>

        <div className="space-y-2">
          <Label htmlFor="post-score">Symptom score now *</Label>
          <Input
            id="post-score"
            value={postDoseScore}
            onChange={(e) => setPostDoseScore(e.target.value)}
            aria-required="true"
            aria-describedby="post-score-hint"
          />
          <p id="post-score-hint" className="text-sm text-muted-foreground">
            For example: pain 2/10 (mild), nausea resolved, temp 37.1 °C.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="prn-outcome">Response *</Label>
          <Select value={outcomeResponse} onValueChange={(val: any) => setOutcomeResponse(val)}>
            <SelectTrigger
              id="prn-outcome"
              className="h-auto min-h-9 text-left touch:min-h-11 [&>span]:line-clamp-none [&>span]:whitespace-normal"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="effective">
                Effective — Significant Relief (&gt; 50% improvement)
              </SelectItem>
              <SelectItem value="partially_effective">
                Partially Effective — Mild Relief (Acceptable)
              </SelectItem>
              <SelectItem value="ineffective">
                Ineffective — Refractory (No Change in Symptoms)
              </SelectItem>
              <SelectItem value="adverse_reaction">
                Adverse Reaction / Excessive Sedation
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="outcome-notes">Remarks</Label>
          <Textarea
            id="outcome-notes"
            value={outcomeNotes}
            onChange={(e) => setOutcomeNotes(e.target.value)}
            rows={2}
          />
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
            loading={isLoading}
            disabled={!postDoseScore.trim()}
          >
            Save reassessment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
