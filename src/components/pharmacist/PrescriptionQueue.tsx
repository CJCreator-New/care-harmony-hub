import { useEffect, useRef, useState } from 'react';
import { format, formatDistanceToNowStrict } from 'date-fns';
import { CheckCircle2, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';

import { DataError } from '@/components/common/DataStatus';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { AskPrescriberDialog } from '@/components/pharmacy/AskPrescriberDialog';
import { DispenseDialog } from '@/components/pharmacy/DispenseDialog';
import type { MedicineLabel } from '@/components/pharmacy/medicineLabel';
import { MedicineLabels } from '@/components/pharmacy/MedicineLabels';
import { PrescriptionApprovalModal } from '@/components/pharmacy/PrescriptionApprovalModal';
import { PrescriptionDetailsDialog } from '@/components/pharmacy/PrescriptionDetailsDialog';
import { PrescriptionStatusBadge } from '@/components/pharmacy/PrescriptionStatusBadge';
import {
  PrescriptionItemLines,
  SafetyAlertBadges,
} from '@/components/pharmacy/PrescriptionSummary';
import { priorityOf, sortPrescriptionQueue } from '@/components/pharmacy/prescriptionOrder';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SkeletonTable } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/sonner';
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
import { usePermissions } from '@/hooks/usePermissions';
import {
  useApprovePrescription,
  useCancelEmptyPrescriptions,
  usePrescriptions,
  usePrescriptionsRealtime,
  type Prescription,
} from '@/lib/hooks/pharmacy';
import { canAsk, canDispense } from '@/modules/prescription-dispensing';

type View = 'todo' | 'asked' | 'finished';

type OpenDialog =
  | { kind: 'approve' | 'dispense' | 'details'; prescription: Prescription }
  | { kind: 'ask'; prescription: Prescription; question?: string };

const EMPTY: Record<View, { title: string; description: string }> = {
  todo: {
    title: 'No prescriptions to check or dispense',
    description: 'A prescription appears here as soon as a doctor signs it.',
  },
  asked: {
    title: 'No open questions',
    description: 'A prescription waits here after you ask the prescriber about it.',
  },
  finished: {
    title: 'Nothing dispensed yet',
    description: 'The last 50 dispensed or cancelled prescriptions show here.',
  },
};

const patientName = ({ patient }: Prescription) =>
  patient ? `${patient.first_name} ${patient.last_name}` : 'Patient not recorded';
const prescriberName = ({ prescriber }: Prescription) =>
  prescriber?.last_name ? `Dr. ${prescriber.last_name}` : 'Prescriber not recorded';

/** A new prescription is saved in two steps. Younger than this, its medicines may still come. */
const EMPTY_AFTER_MS = 5 * 60_000;

export function PrescriptionQueue() {
  const [view, setView] = useState<View>('todo');
  const [searchTerm, setSearchTerm] = useState('');
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [printing, setPrinting] = useState<{
    prescription: Prescription;
    labels: MedicineLabel[];
  } | null>(null);
  const listRef = useRef<HTMLElement>(null);

  usePrescriptionsRealtime();
  const open = usePrescriptions('open');
  const { data, isLoading, isError, refetch } = usePrescriptions(
    view === 'finished' ? 'finished' : 'open'
  );
  const { mutateAsync: approve } = useApprovePrescription();
  const cancelEmpty = useCancelEmptyPrescriptions();
  const isPharmacist = usePermissions().can('prescriptions:dispense');

  const openNextStep = (prescription: Prescription) => {
    const canAct =
      isPharmacist && (prescription.status === 'pending' || canDispense(prescription.status));
    const kind = prescription.status === 'pending' ? 'approve' : 'dispense';
    setDialog({ kind: canAct ? kind : 'details', prescription });
  };

  // The dashboard links to one prescription. It opens once, and leaves the address clean.
  const [searchParams, setSearchParams] = useSearchParams();
  const linkedId = searchParams.get('prescription');
  const openRows = open.data?.rows;
  useEffect(() => {
    if (!linkedId || !openRows) return;
    const linked = openRows.find(({ id }) => id === linkedId);
    if (linked) openNextStep(linked);
    else toast.info('This prescription is not in the queue any more');
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each link
  }, [linkedId, openRows]);

  const isAsked = ({ status }: Prescription) => status === 'pending_clarification';
  const inView = (data?.rows ?? []).filter(
    (one) => view === 'finished' || isAsked(one) === (view === 'asked')
  );
  const words = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
  const found = inView.filter((one) => {
    const text = `${patientName(one)} ${one.patient?.mrn ?? ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  // The finished ones come newest first.
  const rows = view === 'finished' ? found : sortPrescriptionQueue(found);
  const asked = open.data?.rows.filter(isAsked).length;
  const emptyOnes = (open.data?.empty ?? []).filter(
    ({ created_at }) => Date.now() - new Date(created_at).getTime() > EMPTY_AFTER_MS
  );

  /** The row leaves the list, so its button cannot take the focus back. */
  const finish = () => {
    setDialog(null);
    window.setTimeout(() => listRef.current?.focus({ preventScroll: true }), 50);
  };

  const rowActions = (one: Prescription) => {
    const forPatient = (
      <span className="sr-only">
        {' '}
        for {patientName(one)}, {one.items[0]?.medication_name}
      </span>
    );
    const isToCheck = one.status === 'pending';
    if (!isPharmacist || !(isToCheck || canDispense(one.status)))
      return (
        <Button variant="outline" size="sm" onClick={() => openNextStep(one)}>
          Details
          {forPatient}
        </Button>
      );
    return (
      <>
        <Button size="sm" onClick={() => openNextStep(one)}>
          {isToCheck
            ? 'Review & Approve'
            : one.status === 'partially_dispensed'
              ? 'Dispense remainder'
              : 'Dispense'}
          {forPatient}
        </Button>
        {canAsk(one.status) && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog({ kind: 'ask', prescription: one })}
          >
            Ask prescriber
            {forPatient}
          </Button>
        )}
      </>
    );
  };

  return (
    <section ref={listRef} tabIndex={-1} aria-label="Prescriptions" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          label="Prescriptions to show"
          value={view}
          onValueChange={setView}
          options={[
            {
              value: 'todo',
              label: 'To do',
              count: open.data && open.data.rows.length - (asked ?? 0),
            },
            { value: 'asked', label: 'With the prescriber', count: asked },
            { value: 'finished', label: 'Finished' },
          ]}
        />
        <div className="relative w-full min-w-0 sm:w-auto sm:max-w-md sm:flex-1 sm:basis-56">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search prescriptions"
            placeholder="Search by patient or MRN..."
            className="pl-9"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>
      </div>

      {isError ? (
        <DataError resource="prescriptions" onRetry={() => void refetch()} />
      ) : isLoading || !data ? (
        <div role="status" aria-busy="true" aria-label="Loading prescriptions">
          <SkeletonTable rows={6} columns={6} />
        </div>
      ) : rows.length === 0 ? (
        <div className="surface">
          {searchTerm && inView.length > 0 ? (
            <EmptyState
              icon={Search}
              title="No prescriptions match"
              description={`Nothing found for "${searchTerm}" in this list. Search looks at patient names and MRNs.`}
              action={
                <Button variant="outline" onClick={() => setSearchTerm('')}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState icon={CheckCircle2} {...EMPTY[view]} />
          )}
        </div>
      ) : (
        <>
          <div className="surface hidden md:block">
            <Table scrollLabel="Prescriptions">
              <TableHeader>
                <TableRow>
                  <TableHead>Priority</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Medication</TableHead>
                  <TableHead>Prescribed</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Next step</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((one) => (
                  <TableRow key={one.id}>
                    <TableCell className="align-top">
                      <PriorityBadge priority={priorityOf(one)} />
                    </TableCell>
                    <TableCell className="align-top">
                      <span className="block font-medium">{patientName(one)}</span>
                      <span className="identifier whitespace-nowrap text-muted-foreground">
                        {one.patient?.mrn}
                      </span>
                    </TableCell>
                    <TableCell className="space-y-1.5 align-top">
                      <SafetyAlertBadges prescription={one} />
                      <PrescriptionItemLines items={one.items} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap align-top">
                      {formatDistanceToNowStrict(new Date(one.created_at), { addSuffix: true })}
                      <span className="block text-xs text-muted-foreground">
                        {format(new Date(one.created_at), 'd MMM yyyy, HH:mm')}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {prescriberName(one)}
                      </span>
                    </TableCell>
                    <TableCell className="align-top">
                      <PrescriptionStatusBadge status={one.status} />
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-wrap justify-end gap-2">{rowActions(one)}</div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <TableCardList>
            {rows.map((one) => (
              <TableCard
                key={one.id}
                title={
                  <span className="grid gap-2">
                    <span className="flex flex-wrap items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block break-words">{patientName(one)}</span>
                        <span className="identifier font-normal text-muted-foreground">
                          {one.patient?.mrn}
                        </span>
                      </span>
                      <PriorityBadge priority={priorityOf(one)} />
                    </span>
                    <SafetyAlertBadges prescription={one} />
                  </span>
                }
                fields={[
                  { label: 'Medication', value: <PrescriptionItemLines items={one.items} /> },
                  { label: 'Status', value: <PrescriptionStatusBadge status={one.status} /> },
                  {
                    label: 'Prescribed',
                    value: `${formatDistanceToNowStrict(new Date(one.created_at), { addSuffix: true })}, ${prescriberName(one)}`,
                  },
                ]}
                actions={rowActions(one)}
              />
            ))}
          </TableCardList>
          {data.isCutOff && view !== 'finished' && (
            <p className="text-sm text-muted-foreground">
              Only the 300 that have waited longest are shown.
            </p>
          )}
        </>
      )}

      {isPharmacist && emptyOnes.length > 0 && (
        <div className="surface flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-sm">
          <div className="min-w-0 flex-1 basis-52">
            <p className="font-medium">
              {emptyOnes.length === 1
                ? 'One prescription was saved without medicines'
                : `${emptyOnes.length} prescriptions were saved without medicines`}
            </p>
            <p className="break-words text-muted-foreground">
              {emptyOnes
                .slice(0, 3)
                .map((one) => `${patientName(one)} (${prescriberName(one)})`)
                .join(', ')}
              {emptyOnes.length > 3 && ` and ${emptyOnes.length - 3} more`}. Ask the doctor to write
              it again.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            loading={cancelEmpty.isPending}
            onClick={() => cancelEmpty.mutate(emptyOnes.map(({ id }) => id))}
          >
            Cancel empty prescriptions
          </Button>
        </div>
      )}

      {dialog?.kind === 'approve' && (
        <PrescriptionApprovalModal
          key={dialog.prescription.id}
          prescription={dialog.prescription}
          onClose={() => setDialog(null)}
          onApprove={async (approval) => {
            const approved = await approve({
              prescriptionId: dialog.prescription.id,
              seenVersion: dialog.prescription.version,
              ...approval,
            });
            // Straight on: the pharmacist has the packs and the patient at hand.
            setDialog({
              kind: 'dispense',
              prescription: { ...dialog.prescription, ...approved },
            });
          }}
        />
      )}
      {dialog?.kind === 'dispense' && (
        <DispenseDialog
          key={dialog.prescription.id}
          prescription={dialog.prescription}
          onClose={() => setDialog(null)}
          onAsk={(question) =>
            setDialog({ kind: 'ask', prescription: dialog.prescription, question })
          }
          onDispensed={({ status, warnings }, labels) => {
            const { prescription } = dialog;
            finish();
            toast.success(
              status === 'dispensed'
                ? `Dispensed for ${patientName(prescription)}`
                : `Part dispensed for ${patientName(prescription)}. The rest stays in the queue.`,
              {
                duration: 10_000,
                description: warnings.join(' ') || undefined,
                ...(labels.length > 0 && {
                  action: {
                    label: 'Print labels',
                    onClick: () => setPrinting({ prescription, labels }),
                  },
                }),
              }
            );
          }}
        />
      )}
      {dialog?.kind === 'ask' && (
        <AskPrescriberDialog
          key={dialog.prescription.id}
          prescription={dialog.prescription}
          question={dialog.question}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'details' && (
        <PrescriptionDetailsDialog
          prescription={dialog.prescription}
          onClose={() => setDialog(null)}
        />
      )}
      {printing && <MedicineLabels {...printing} onClose={() => setPrinting(null)} />}
    </section>
  );
}
