import { useState } from 'react';
import { format, parseISO } from 'date-fns';
import { toast } from 'sonner';
import { DataError } from '@/components/common/DataStatus';
import { fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useAcknowledgeHandover,
  useMyHandovers,
  type CriticalPatient,
  type Handover,
} from '@/hooks/useShiftHandover';
import { ShiftHandoverModal } from './ShiftHandoverModal';

const listOf = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

/** The shift handover block on the nurse dashboard: what waits for this nurse, and handing over. */
export function HandoversForMe() {
  const { data, isLoading, isError, refetch } = useMyHandovers();
  const [open, setOpen] = useState<'read' | 'write' | null>(null);
  const waiting = data?.length ?? 0;

  return (
    <section aria-labelledby="handover-title">
      <h2 id="handover-title" className="mb-3 text-base font-semibold">
        Shift handover
      </h2>
      {isError && !data ? (
        <DataError
          resource="the handovers for you"
          onRetry={() => void refetch()}
          className="mb-3"
        />
      ) : isLoading ? (
        <Skeleton className="mb-3 h-5 w-56 max-w-full" />
      ) : (
        <p
          className={
            waiting > 0 ? 'mb-3 text-sm font-medium' : 'mb-3 text-sm text-muted-foreground'
          }
        >
          {waiting === 0
            ? 'No handover is waiting for you.'
            : `${waiting} ${waiting === 1 ? 'handover waits' : 'handovers wait'} for you to read.`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {waiting > 0 && (
          <Button variant="outline" onClick={() => setOpen('read')}>
            Read handover
          </Button>
        )}
        <Button variant={waiting > 0 ? 'ghost' : 'outline'} onClick={() => setOpen('write')}>
          Hand over my shift
        </Button>
      </div>

      <Dialog open={open === 'read'} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Handovers for you</DialogTitle>
            <DialogDescription>
              Read each one, then acknowledge it to take over the shift.
            </DialogDescription>
          </DialogHeader>
          {waiting === 0 ? (
            <p className="text-sm">You have acknowledged every handover.</p>
          ) : (
            <ul className="divide-y">
              {data?.map((handover) => (
                <HandoverToRead key={handover.id} handover={handover} />
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      <ShiftHandoverModal open={open === 'write'} onClose={() => setOpen(null)} />
    </section>
  );
}

function HandoverToRead({ handover }: { handover: Handover }) {
  const acknowledge = useAcknowledgeHandover();
  const critical = listOf<CriticalPatient>(handover.critical_patients);
  const tasks = listOf<string>(handover.pending_tasks);

  return (
    <li className="space-y-4 py-5 first:pt-0 last:pb-0">
      <h3 className="text-base font-semibold">
        From {handover.outgoing ? fullName(handover.outgoing) : 'a nurse without a profile'}
        <span className="block text-sm font-normal text-muted-foreground">
          {handover.shift_type} shift of {format(parseISO(handover.shift_date), 'd MMM yyyy')},
          written {format(new Date(handover.created_at), 'HH:mm')}
        </span>
      </h3>
      {critical.length > 0 && (
        <div>
          <h4 className="mb-1 text-sm font-semibold">Patients to watch</h4>
          <ul className="space-y-2 text-sm">
            {critical.map((patient, index) => (
              <li key={`${patient.patient_id}-${index}`} className="break-words">
                <span className="font-medium">{patient.patient_name}</span>
                {patient.notes && <span className="block">{patient.notes}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {tasks.length > 0 && (
        <div>
          <h4 className="mb-1 text-sm font-semibold">Still to do</h4>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {tasks.map((task, index) => (
              <li key={`${task}-${index}`} className="break-words">
                {task}
              </li>
            ))}
          </ul>
        </div>
      )}
      {handover.notes && (
        <div>
          <h4 className="mb-1 text-sm font-semibold">Notes</h4>
          <p className="whitespace-pre-wrap break-words text-sm">{handover.notes}</p>
        </div>
      )}
      <Button
        loading={acknowledge.isPending}
        onClick={() =>
          acknowledge.mutate(handover.id, {
            onSuccess: () => toast.success('Handover acknowledged'),
            onError: () => toast.error('Not acknowledged. Check the connection and try again.'),
          })
        }
      >
        Acknowledge handover
      </Button>
    </li>
  );
}
