import { useId, useState } from 'react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { ChoiceGroup } from '@/components/lab/ChoiceGroup';
import { labResults, type LabPriority } from '@/components/lab/labOrder';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { OrderDialog } from '@/components/lab/OrderDialog';
import { StepFooter } from '@/components/lab/StepFooter';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import {
  useRejectSample,
  type LabOrderWithPatient,
  type RejectionOutcome,
} from '@/hooks/useLabOrders';

const REASONS = [
  { value: 'gross_hemolysis', label: 'Haemolysed' },
  { value: 'clotted_specimen', label: 'Clotted' },
  { value: 'quantity_not_sufficient', label: 'Not enough in the tube' },
  { value: 'wrong_container', label: 'Wrong tube' },
  { value: 'unlabeled_or_mismatched', label: 'No label, or the label is for someone else' },
  { value: 'iv_fluid_contamination', label: 'Diluted by a drip' },
  { value: 'other', label: 'Another reason' },
] as const;

type Reason = (typeof REASONS)[number]['value'];

const REDRAW = [
  { value: 'urgent', label: 'Yes, urgent' },
  { value: 'same', label: 'Yes, with the same priority' },
  { value: 'none', label: 'No, cancel the order' },
] as const;

type Redraw = (typeof REDRAW)[number]['value'];

const redrawPriority = (redraw: Redraw, before: string | null): LabPriority | null => {
  if (redraw === 'none') return null;
  if (redraw === 'urgent') return 'urgent';
  return before === 'urgent' || before === 'high' ? before : 'normal';
};

/** Says only what is known: who has a notice, and whom to phone. */
function sayWhatHappened(isRedraw: boolean, { doctorTold, nursesTold }: RejectionOutcome) {
  const title = isRedraw
    ? 'Sample rejected. The order is back under “To collect”.'
    : 'Sample rejected. The order is cancelled.';
  const told = [
    doctorTold && 'the ordering doctor',
    nursesTold > 0 && (nursesTold === 1 ? '1 nurse' : `${nursesTold} nurses`),
  ].filter(Boolean);
  const phone = [
    !doctorTold && 'the ordering doctor',
    isRedraw && !nursesTold && 'the ward',
  ].filter(Boolean);
  const description = [
    told.length > 0 && `A notice went to ${told.join(' and ')}.`,
    phone.length > 0 && `No notice reached ${phone.join(' or ')}: phone them.`,
  ]
    .filter(Boolean)
    .join(' ');
  if (phone.length > 0) toast.warning(title, { description, duration: Infinity });
  else toast.success(title, { description });
}

interface RejectSampleDialogProps {
  order: LabOrderWithPatient | null;
  onClose: () => void;
}

export function RejectSampleDialog({ order, onClose }: RejectSampleDialogProps) {
  return (
    <OrderDialog order={order} onClose={onClose} className="sm:max-w-xl">
      {(rejected) => <RejectForm order={rejected} onClose={onClose} />}
    </OrderDialog>
  );
}

function RejectForm({ order, onClose }: { order: LabOrderWithPatient; onClose: () => void }) {
  const id = useId();
  const reject = useRejectSample();
  const [reason, setReason] = useState<Reason | ''>('');
  const [note, setNote] = useState('');
  const [redraw, setRedraw] = useState<Redraw | ''>('');
  const barcode = labResults(order).accession?.barcode;

  const save = () => {
    if (!reason || !redraw) return;
    reject.mutate(
      {
        order,
        rejection: {
          reasonCode: reason,
          // "Another reason" says nothing to the ward. What was typed does.
          reasonLabel:
            reason === 'other' ? note.trim() : REASONS.find(({ value }) => value === reason)!.label,
          note: reason === 'other' ? '' : note,
          redraw: redrawPriority(redraw, order.priority),
        },
      },
      {
        onSuccess: (outcome) => {
          sayWhatHappened(redraw !== 'none', outcome);
          onClose();
        },
      }
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Reject sample</DialogTitle>
        <DialogDescription>
          The ordering doctor gets a notice with the reason. If you ask for a new sample, the nurses
          get one too.
        </DialogDescription>
      </DialogHeader>

      <LabOrderSummary order={order}>
        {barcode && (
          <p className="text-muted-foreground">
            Sample <span className="identifier break-all">{barcode}</span>
          </p>
        )}
      </LabOrderSummary>

      <div className="space-y-5">
        <ChoiceGroup
          label="What is wrong with the sample? *"
          columns={2}
          value={reason}
          onValueChange={setReason}
          options={REASONS}
        />
        <Field
          id={`${id}-note`}
          label={reason === 'other' ? 'The reason *' : 'What to do differently (optional)'}
        >
          <Textarea
            id={`${id}-note`}
            rows={2}
            aria-required={reason === 'other'}
            placeholder={reason === 'other' ? undefined : 'Take it from the other arm'}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        <ChoiceGroup
          label="Is a new sample needed? *"
          value={redraw}
          onValueChange={setRedraw}
          options={REDRAW}
        />
      </div>

      <StepFooter
        error={reject.error}
        onCancel={onClose}
        missing={[
          !(reason === 'other' ? note.trim().length > 2 : reason) && 'the reason',
          !redraw && 'whether a new sample is needed',
        ].filter((question): question is string => !!question)}
      >
        {(props) => (
          <Button {...props} variant="destructive" onClick={save} loading={reject.isPending}>
            Reject sample
          </Button>
        )}
      </StepFooter>
    </>
  );
}
