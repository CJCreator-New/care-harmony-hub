import { format } from 'date-fns';

import { resultText } from '@/components/consultations/labResults';
import {
  inMinutes,
  labResults,
  orderNoteOf,
  resultTime,
  type SampleRejection,
} from '@/components/lab/labOrder';
import { LabOrderSummary } from '@/components/lab/LabOrderSummary';
import { OrderDialog } from '@/components/lab/OrderDialog';
import { fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useOrderingDoctor, type LabOrderWithPatient } from '@/hooks/useLabOrders';

const moment = (at: string) => format(new Date(at), 'd MMM yyyy, HH:mm');

const rejectedBecause = ({ reasonLabel, note, barcode }: SampleRejection) =>
  [`Sample rejected: ${reasonLabel}`, note, barcode && `sample ${barcode}`]
    .filter(Boolean)
    .join('. ');

/** What happened to the order, from the order itself: only steps that were saved. */
function stepsOf(order: LabOrderWithPatient, doctor: string | null) {
  const { accession, rejections, acknowledgment } = labResults(order);
  const collected = order.collected_at ?? accession?.collectedAt;
  return [
    { at: order.created_at, text: doctor ? `Ordered by Dr ${doctor}` : 'Ordered' },
    ...(rejections ?? []).map((rejection) => ({
      at: rejection.rejectedAt,
      text: rejectedBecause(rejection),
    })),
    collected && {
      at: collected,
      text: [
        'Sample collected',
        accession?.barcode,
        accession?.containerType ?? order.specimen_type,
        accession?.collectionSite,
      ]
        .filter(Boolean)
        .join(', '),
    },
    order.status === 'completed' &&
      order.completed_at && { at: order.completed_at, text: 'Result saved' },
    acknowledgment && {
      at: acknowledgment.acknowledgedAt,
      text: [
        `Read back by ${acknowledgment.clinicianName} (${acknowledgment.clinicianRole}), ${acknowledgment.communicationChannel.toLowerCase()}, ${inMinutes(
          Math.max(
            0,
            Math.round((Date.parse(acknowledgment.acknowledgedAt) - resultTime(order)) / 60_000)
          )
        )} after the result`,
        acknowledgment.notes,
      ]
        .filter(Boolean)
        .join('. '),
    },
  ]
    .filter((step): step is { at: string; text: string } => !!step)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

interface ViewOrderDialogProps {
  order: LabOrderWithPatient | null;
  onClose: () => void;
}

export function ViewOrderDialog({ order, onClose }: ViewOrderDialogProps) {
  return (
    <OrderDialog order={order} onClose={onClose} className="sm:max-w-2xl">
      {(shown) => <OrderDetails order={shown} onClose={onClose} />}
    </OrderDialog>
  );
}

function OrderDetails({ order, onClose }: { order: LabOrderWithPatient; onClose: () => void }) {
  const { data: doctor } = useOrderingDoctor(order.ordered_by);
  const isFinished = order.status === 'completed';
  const note = orderNoteOf(order);
  return (
    <>
      <DialogHeader>
        <DialogTitle>{isFinished ? 'Lab result' : 'Lab order'}</DialogTitle>
        <DialogDescription>
          {isFinished
            ? 'As the doctor sees it. A saved result cannot be changed here.'
            : 'There is no result yet.'}
        </DialogDescription>
      </DialogHeader>

      <LabOrderSummary order={order}>
        {note && <p className="break-words">Doctor’s note: {note}</p>}
      </LabOrderSummary>

      {isFinished && (
        <section aria-labelledby="lab-result-text" className="space-y-1">
          <h3 id="lab-result-text" className="text-sm font-semibold">
            Result
          </h3>
          <p className="whitespace-pre-line break-words text-sm">
            {resultText(order) || 'No text was saved.'}
          </p>
          {order.normal_range && (
            <p className="text-sm text-muted-foreground">Normal: {order.normal_range}</p>
          )}
        </section>
      )}

      <section aria-labelledby="lab-order-steps" className="space-y-1">
        <h3 id="lab-order-steps" className="text-sm font-semibold">
          What happened
        </h3>
        <ol className="space-y-1 text-sm">
          {stepsOf(order, doctor ? fullName(doctor) : null).map(({ at, text }) => (
            <li key={`${at}-${text}`} className="grid gap-x-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
              <span className="text-muted-foreground">{moment(at)}</span>
              <span className="break-words">{text}</span>
            </li>
          ))}
        </ol>
      </section>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </DialogFooter>
    </>
  );
}
