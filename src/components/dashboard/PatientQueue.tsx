import { Link } from 'react-router-dom';
import { ArrowRight, Users } from 'lucide-react';
import { useActiveQueue, useClaimQueuePatient, useQueueRealtime } from '@/hooks/useQueue';
import { usePatientChecklists } from '@/hooks/useNurseWorkflow';
import { useAuth } from '@/contexts/AuthContext';
import { DATA_UNAVAILABLE, DataError } from '@/components/common/DataStatus';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { formatWait, minutesWaited } from '@/components/queue/waitTime';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const ROWS_SHOWN = 5;

const statusLabels: Record<string, string> = {
  waiting: 'Waiting',
  called: 'Called',
  in_prep: 'In preparation',
  in_service: 'In service',
  completed: 'Completed',
};

export function PatientQueue() {
  const { data: queue, isError, refetch } = useActiveQueue();
  const { checklists = [] } = usePatientChecklists();
  const { primaryRole } = useAuth();
  const claimPatient = useClaimQueuePatient();
  const canClaim = primaryRole === 'doctor' || primaryRole === 'admin';

  // Enable realtime updates
  useQueueRealtime();

  // Check if patient has prep checklist completed
  const isPatientReady = (patientId: string, status: string) =>
    status === 'waiting' &&
    checklists.some((c) => c.patient_id === patientId && c.ready_for_doctor);

  return (
    <section aria-labelledby="patient-queue" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id="patient-queue" className="text-base font-semibold">
            Patient queue
          </h2>
          {/* The dash means "we do not know". A 0 here would mean "nobody is waiting". */}
          {isError ? (
            <p className="text-sm text-muted-foreground">{`${DATA_UNAVAILABLE} patients active`}</p>
          ) : (
            !!queue?.length && (
              <p className="text-sm text-muted-foreground">
                {`${queue.length} ${queue.length === 1 ? 'patient' : 'patients'} active`}
              </p>
            )
          )}
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link to="/queue">
            Open queue
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>

      {isError ? (
        <DataError resource="the patient queue" onRetry={() => void refetch()} />
      ) : !queue ? (
        <div role="status" aria-label="Loading patient queue" className="surface divide-y">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="space-y-2 px-4 py-3">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-4 w-3/5" />
            </div>
          ))}
        </div>
      ) : queue.length === 0 ? (
        <EmptyState
          icon={Users}
          size="sm"
          className="surface"
          title="No patients in queue"
          description="Patients appear here once they are checked in."
        />
      ) : (
        <ul className="surface divide-y overflow-hidden">
          {queue.slice(0, ROWS_SHOWN).map((entry) => (
            <li
              key={entry.id}
              className={cn(
                'flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm',
                entry.emergency_bypass && 'bg-destructive-subtle'
              )}
            >
              <div className="min-w-0 flex-1 basis-56 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold tabular-nums">#{entry.queue_number}</span>
                  <span className="min-w-0 break-words font-medium">
                    {entry.patient?.first_name} {entry.patient?.last_name}
                  </span>
                  {entry.priority && entry.priority !== 'normal' && (
                    <PriorityBadge priority={entry.priority} />
                  )}
                  {entry.emergency_bypass && (
                    <Badge variant="emergency">Emergency bypass, pinned</Badge>
                  )}
                </div>
                <p className="break-words text-muted-foreground">
                  <span className="identifier">{entry.patient?.mrn}</span>
                  {`, ${entry.department || 'General'}, `}
                  {isPatientReady(entry.patient_id, entry.status) ? (
                    <span className="font-medium text-success">Ready for doctor</span>
                  ) : (
                    (statusLabels[entry.status] ?? entry.status).toLowerCase()
                  )}
                </p>
              </div>
              <p className="shrink-0 tabular-nums">
                <span className="sr-only">Waited </span>
                {formatWait(minutesWaited(entry.check_in_time))}
              </p>
              {canClaim && (entry.status === 'waiting' || entry.status === 'called') && (
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Claim ${entry.patient?.first_name ?? ''} ${entry.patient?.last_name ?? ''}`.trim()}
                  onClick={() => claimPatient.mutate(entry.id)}
                  disabled={claimPatient.isPending}
                >
                  Claim
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
