import { format } from 'date-fns';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { UpdateVisit, VisitDraft } from '../useVisitDraft';
import { SoapNote } from '../SoapNote';
import { StepHeading, StepSection } from './StepSection';

interface SummaryStepProps {
  data: VisitDraft;
  onUpdate: UpdateVisit;
  vitals: { label: string; value: string }[];
  /** Opens the step where a part was written. */
  onOpenStep: (step: number) => void;
}

export function SummaryStep({ data, onUpdate, vitals, onOpenStep }: SummaryStepProps) {
  const hasOrders = data.prescriptions.length + data.lab_orders.length > 0;

  return (
    <div className="space-y-6">
      <StepHeading
        title="Summary and hand-off"
        description="Your note, put together from the earlier steps. Check it, then complete the visit."
      />

      <SoapNote draft={data} vitals={vitals} onOpenStep={onOpenStep} />

      <div className="space-y-2">
        <Label htmlFor="clinical_notes">Anything to add to the note</Label>
        <Textarea
          id="clinical_notes"
          className="min-h-24"
          value={data.clinical_notes}
          onChange={(e) => onUpdate('clinical_notes', e.target.value)}
        />
      </div>

      <StepSection
        title="Follow-up"
        description="The date goes on your task list, and the front desk is asked to book it."
      >
        <div className="space-y-2">
          <Label htmlFor="follow_up_date">Follow-up date</Label>
          <Input
            id="follow_up_date"
            type="date"
            min={format(new Date(), 'yyyy-MM-dd')}
            className="sm:w-56"
            value={data.follow_up_date}
            onChange={(e) => onUpdate('follow_up_date', e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="follow_up_notes">What the patient should do until then</Label>
          <Textarea
            id="follow_up_notes"
            value={data.follow_up_notes}
            onChange={(e) => onUpdate('follow_up_notes', e.target.value)}
          />
        </div>
      </StepSection>

      {hasOrders && (
        <StepSection title="Hand-off">
          <div className="space-y-2">
            <Label htmlFor="handoff_notes">Note for the pharmacy and the laboratory</Label>
            <Textarea
              id="handoff_notes"
              value={data.handoff_notes}
              onChange={(e) => onUpdate('handoff_notes', e.target.value)}
            />
          </div>
        </StepSection>
      )}
    </div>
  );
}
