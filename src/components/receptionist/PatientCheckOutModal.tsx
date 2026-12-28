import { useState } from 'react';
import { ChevronRight, TriangleAlert, Users } from 'lucide-react';

import { PatientBill } from '@/components/billing/PatientBill';
import { DataError } from '@/components/common/DataStatus';
import { fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { usePatientBalance } from '@/hooks/useBilling';
import { useActiveQueue, useCompleteService, type QueueEntry } from '@/hooks/useQueue';
import { formatCurrency } from '@/lib/format';

const nameOf = (entry: QueueEntry) =>
  entry.patient ? fullName(entry.patient) : 'Patient name not available';

function ChooseVisit({ onChoose }: { onChoose: (entry: QueueEntry) => void }) {
  const { data, isError, refetch } = useActiveQueue();
  if (isError) return <DataError resource="the queue" onRetry={() => void refetch()} />;
  if (!data)
    return (
      <div role="status" aria-label="Loading patients in service" className="space-y-2">
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
    );
  const inService = data.filter((entry) => entry.status === 'in_service');
  if (inService.length === 0)
    return (
      <EmptyState
        icon={Users}
        size="sm"
        title="No patients in service"
        description="A patient can be checked out once their service has started."
      />
    );
  return (
    <ul
      aria-label="Patients in service"
      className="max-h-80 divide-y overflow-y-auto rounded-xl border"
    >
      {inService.map((entry) => (
        <li key={entry.id}>
          <button
            type="button"
            onClick={() => onChoose(entry)}
            className="flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors duration-press hover:bg-accent focus-visible:-outline-offset-2"
          >
            <span className="w-10 shrink-0 font-semibold tabular-nums">#{entry.queue_number}</span>
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">{nameOf(entry)}</span>
              <span className="identifier block text-muted-foreground">{entry.patient?.mrn}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

interface VisitProps {
  entry: QueueEntry;
  onBack?: () => void;
  onDone: () => void;
}

/** The bill and the check-out on one screen. */
function CheckOut({ entry, onBack, onDone }: VisitProps) {
  const completeService = useCompleteService();
  const { totalDue, isError } = usePatientBalance(entry.patient_id);
  const [failure, setFailure] = useState<string>();

  const checkOut = async () => {
    setFailure(undefined);
    try {
      await completeService.mutateAsync(entry.id);
      onDone();
    } catch (error) {
      setFailure((error as Error).message);
    }
  };

  return (
    <>
      <PatientBill
        patient={{
          id: entry.patient_id,
          first_name: entry.patient?.first_name ?? '',
          last_name: entry.patient?.last_name ?? '',
          mrn: entry.patient?.mrn ?? '',
        }}
      />
      {!!totalDue && (
        <Alert variant="warning" role="note">
          <TriangleAlert />
          <AlertTitle>{formatCurrency(totalDue)} is still due</AlertTitle>
          <AlertDescription>
            You can check the patient out. The amount stays on the billing page.
          </AlertDescription>
        </Alert>
      )}
      {isError && (
        <p className="text-sm">What this patient owes is not known. Read it before they leave.</p>
      )}
      {failure && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Not checked out</AlertTitle>
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        {onBack && (
          <Button variant="outline" onClick={onBack} disabled={completeService.isPending}>
            Back
          </Button>
        )}
        <Button onClick={() => void checkOut()} loading={completeService.isPending}>
          Check out
        </Button>
      </DialogFooter>
    </>
  );
}

interface PatientCheckOutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The visit of the row this was opened from. Without it, the desk chooses one. */
  queueEntry?: QueueEntry | null;
}

export function PatientCheckOutModal({
  open,
  onOpenChange,
  queueEntry,
}: PatientCheckOutModalProps) {
  const [chosen, setChosen] = useState<QueueEntry | null>(null);
  const entry = queueEntry ?? chosen;

  const handleOpenChange = (next: boolean) => {
    if (!next) setChosen(null);
    onOpenChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="break-words">
            {entry ? `Check out ${nameOf(entry)}` : 'Check a patient out'}
          </DialogTitle>
          <DialogDescription>
            {entry ? (
              <>
                <span className="identifier">{entry.patient?.mrn}</span>, queue number{' '}
                {entry.queue_number}
              </>
            ) : (
              'Choose the patient who is leaving.'
            )}
          </DialogDescription>
        </DialogHeader>
        {entry ? (
          <CheckOut
            key={entry.id}
            entry={entry}
            onBack={queueEntry ? undefined : () => setChosen(null)}
            onDone={() => handleOpenChange(false)}
          />
        ) : (
          <ChooseVisit onChoose={setChosen} />
        )}
      </DialogContent>
    </Dialog>
  );
}
