import { useState } from 'react';
import { format, formatDistanceToNowStrict } from 'date-fns';
import { PhoneCall } from 'lucide-react';
import { toast } from 'sonner';

import { PriorityBadge } from '@/components/common/PriorityBadge';
import { AutomaticMessages } from '@/components/lab/AutomaticMessages';
import { CollectSampleDialog } from '@/components/lab/CollectSampleDialog';
import { EnterResultDialog } from '@/components/lab/EnterResultDialog';
import {
  COLLECTED_STATUSES,
  labResults,
  needsReadBack,
  orderNoteOf,
} from '@/components/lab/labOrder';
import { RejectSampleDialog } from '@/components/lab/RejectSampleDialog';
import { ViewOrderDialog } from '@/components/lab/ViewOrderDialog';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { MinutesSinceResult, ReadBackDialog } from '@/components/radiology/ReadBackDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { LabOrderWithPatient, ResultOutcome } from '@/hooks/useLabOrders';
import { usePermissions } from '@/hooks/usePermissions';

const STATUS: Record<string, { label: string; variant: 'secondary' | 'info' | 'success' }> = {
  pending: { label: 'To collect', variant: 'secondary' },
  sample_collected: { label: 'Waiting for result', variant: 'info' },
  in_progress: { label: 'Waiting for result', variant: 'info' },
  completed: { label: 'Finished', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'secondary' },
};

type Step = 'collect' | 'reject' | 'result' | 'read-back' | 'view';

const waitsForResult = (order: LabOrderWithPatient) =>
  COLLECTED_STATUSES.includes(order.status) && !needsReadBack(order);

/** The one thing to do with an order now. */
function nextStep(order: LabOrderWithPatient, canWork: boolean): { step: Step; label: string } {
  if (canWork && needsReadBack(order)) return { step: 'read-back', label: 'Record read-back' };
  if (canWork && order.status === 'pending') return { step: 'collect', label: 'Collect sample' };
  if (canWork && waitsForResult(order)) return { step: 'result', label: 'Enter result' };
  return { step: 'view', label: order.status === 'completed' ? 'View result' : 'View order' };
}

/** A second, quieter button where another step is possible as well. */
function otherStep(
  order: LabOrderWithPatient,
  canWork: boolean
): { step: Step; label: string } | null {
  if (!canWork) return null;
  if (needsReadBack(order)) return { step: 'view', label: 'View result' };
  return waitsForResult(order) ? { step: 'reject', label: 'Reject sample' } : null;
}

interface LabWorklistProps {
  /** In the order to work through them, see `byWhatToDoFirst`. */
  orders: LabOrderWithPatient[];
  /** Shows only the first rows. "Save and next" still goes through all orders. */
  limit?: number;
  /** Opens the read-back of the first order at once, if it still needs one. */
  opensReadBack?: boolean;
}

/** Lab orders with their next step, and the dialogs for every step. */
export function LabWorklist({ orders, limit, opensReadBack }: LabWorklistProps) {
  const { actingRole, can } = usePermissions();
  // A doctor orders and reads. The laboratory handles the sample and its result.
  const canWork = actingRole === 'lab_technician' && can('lab:write');
  const [task, setTask] = useState<{ step: Step; order: LabOrderWithPatient } | null>(() =>
    opensReadBack && canWork && needsReadBack(orders[0])
      ? { step: 'read-back', order: orders[0] }
      : null
  );
  const shown = orders.slice(0, limit);
  const orderFor = (step: Step) => (task?.step === step ? task.order : null);
  const close = () => setTask(null);

  const nextToReport = orders.find((order) => order.id !== task?.order.id && waitsForResult(order));

  const afterResult = ({ order, isCritical, doctorTold, check }: ResultOutcome, goOn: boolean) => {
    if (isCritical) {
      setTask({ step: 'read-back', order });
      if (!doctorTold) {
        toast.error('No notice reached the doctor. Phone the doctor now.', { duration: Infinity });
      }
      return;
    }
    if (check?.kind === 'error') {
      toast.warning('Result saved. The second check for critical values did not run.', {
        description: `Look at the values of ${order.test_name} again. If one is critical, phone the doctor.`,
        duration: Infinity,
      });
    } else {
      toast.success(`Result saved: ${order.test_name}`, {
        description: order.patient ? fullName(order.patient) : undefined,
      });
    }
    setTask(goOn && nextToReport ? { step: 'result', order: nextToReport } : null);
  };

  const buttons = (order: LabOrderWithPatient) => {
    const next = nextStep(order, canWork);
    const other = otherStep(order, canWork);
    const forOrder = (
      <span className="sr-only">
        {' '}
        for {order.test_name}
        {order.patient && `, ${fullName(order.patient)}`}
      </span>
    );
    return (
      <>
        {other && (
          <Button
            key="other"
            size="sm"
            variant="ghost"
            onClick={() => setTask({ step: other.step, order })}
          >
            {other.label}
            {forOrder}
          </Button>
        )}
        {/* The same button for every step, so the focus comes back to it after a dialog. */}
        <Button
          key="next"
          size="sm"
          variant={next.step === 'read-back' ? 'destructive' : 'outline'}
          onClick={() => setTask({ step: next.step, order })}
        >
          {next.step === 'read-back' && <PhoneCall aria-hidden="true" />}
          {next.label}
          {forOrder}
        </Button>
      </>
    );
  };

  return (
    <>
      <div className="surface hidden md:block">
        <Table scrollLabel="Lab orders">
          <TableHeader>
            <TableRow>
              <TableHead>Priority</TableHead>
              <TableHead>Patient</TableHead>
              <TableHead>Test</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Ordered</TableHead>
              <TableHead className="text-right">Next step</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((order) => (
              <TableRow
                key={order.id}
                className={needsReadBack(order) ? 'bg-destructive-subtle' : undefined}
              >
                <TableCell>
                  <PriorityBadge priority={order.priority} />
                </TableCell>
                <TableCell>
                  <WhoCell order={order} />
                </TableCell>
                <TableCell>
                  <TestCell order={order} />
                </TableCell>
                <TableCell>
                  <StatusCell order={order} />
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <OrderedCell order={order} />
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap justify-end gap-2">{buttons(order)}</div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <TableCardList>
        {shown.map((order) => (
          <TableCard
            key={order.id}
            className={
              needsReadBack(order) ? 'border-destructive-border bg-destructive-subtle' : undefined
            }
            title={<WhoCell order={order} />}
            fields={[
              { label: 'Test', value: <TestCell order={order} /> },
              { label: 'Priority', value: <PriorityBadge priority={order.priority} /> },
              { label: 'Status', value: <StatusCell order={order} /> },
              { label: 'Ordered', value: <OrderedCell order={order} /> },
            ]}
            actions={buttons(order)}
          />
        ))}
      </TableCardList>

      <CollectSampleDialog order={orderFor('collect')} onClose={close} />
      <RejectSampleDialog order={orderFor('reject')} onClose={close} />
      <EnterResultDialog
        order={orderFor('result')}
        onClose={close}
        hasNext={!!nextToReport}
        onSaved={afterResult}
      />
      <ReadBackDialog order={orderFor('read-back')} onClose={close}>
        {task && <AutomaticMessages orderId={task.order.id} />}
      </ReadBackDialog>
      <ViewOrderDialog order={orderFor('view')} onClose={close} />
    </>
  );
}

function WhoCell({ order: { patient } }: { order: LabOrderWithPatient }) {
  if (!patient) return <span className="font-medium">Name not recorded</span>;
  return (
    <>
      <span className="block break-words font-medium">{fullName(patient)}</span>
      <span className="block font-normal text-muted-foreground">
        <span className="identifier">{patient.mrn}</span>{' '}
        <span className="whitespace-nowrap">
          {ageAndSex(patient.date_of_birth, patient.gender)}
        </span>
      </span>
    </>
  );
}

function TestCell({ order }: { order: LabOrderWithPatient }) {
  const note = orderNoteOf(order);
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="break-words font-medium">{order.test_name}</span>
        {order.is_critical && <Badge variant="emergency">Critical</Badge>}
      </span>
      {note && order.status !== 'completed' && (
        <span className="line-clamp-2 max-w-measure break-words text-muted-foreground">{note}</span>
      )}
    </>
  );
}

function StatusCell({ order }: { order: LabOrderWithPatient }) {
  const { label, variant } = STATUS[order.status] ?? {
    label: order.status,
    variant: 'secondary' as const,
  };
  const { accession } = labResults(order);
  if (needsReadBack(order)) return <MinutesSinceResult order={order} />;
  return (
    <>
      <Badge variant={variant}>{label}</Badge>
      {order.status === 'pending' && order.collection_notes && (
        <span className="mt-1 block max-w-measure break-words">{order.collection_notes}</span>
      )}
      {waitsForResult(order) && accession?.barcode && (
        <span className="identifier mt-1 block break-all text-muted-foreground">
          {accession.barcode}
        </span>
      )}
    </>
  );
}

function OrderedCell({ order: { created_at } }: { order: LabOrderWithPatient }) {
  return (
    <>
      <span className="block">
        {formatDistanceToNowStrict(new Date(created_at), { addSuffix: true })}
      </span>
      <span className="block text-xs text-muted-foreground">
        {format(new Date(created_at), 'd MMM yyyy, HH:mm')}
      </span>
    </>
  );
}
