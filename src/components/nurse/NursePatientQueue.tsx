// @ts-nocheck
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { CircleCheck, OctagonAlert, Search, Users } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { PatientPrepModal } from './PatientPrepModal';
import { format, differenceInMinutes, differenceInYears } from 'date-fns';
import { DataError } from '@/components/common/DataStatus';

/** Rows shown before "Show all", so the sections below stay reachable on a phone. */
const PREVIEW_ROWS = 10;

export function NursePatientQueue({
  onRecordVitals,
}: { onRecordVitals?: (patient: any) => void } = {}) {
  const { hospital } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<any>(null);
  const [showAll, setShowAll] = useState(false);

  // Fetch patients in queue assigned to nurses
  const {
    data: queuePatients = [],
    isLoading,
    isError: queueError,
    refetch,
  } = useQuery<any[]>({
    queryKey: ['nurse-queue', hospital?.id],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.from('patient_queue') as any)
        .select(
          `
          *,
          patient:patients(*),
          appointment:appointments(*)
        `
        )
        .eq('hospital_id', hospital?.id)
        .in('status', ['waiting', 'called', 'in_prep'])
        .order('queue_number', { ascending: true });

      if (error) throw error;
      return data;
    },
    enabled: !!hospital?.id,
    refetchInterval: 10000, // Refresh every 10 seconds
  });

  // Fetch prep status for patients
  const {
    data: prepStatuses = [],
    isError: prepStatusError,
    refetch: refetchPrepStatuses,
  } = useQuery<any[]>({
    queryKey: ['prep-statuses', hospital?.id],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.from('patient_prep_checklists') as any)
        .select('*')
        .eq('hospital_id', hospital?.id)
        .eq('ready_for_doctor', true);

      if (error) throw error;
      return data;
    },
    enabled: !!hospital?.id,
    refetchInterval: 10000,
  });

  const uniqueQueuePatients = Array.from(
    new Map(queuePatients.map((item: any) => [item.patient_id, item])).values()
  );

  const filteredPatients = uniqueQueuePatients.filter(
    (entry: any) =>
      entry.patient?.first_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      entry.patient?.last_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      entry.patient?.mrn?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getDisplayQueueNumber = (entry: any, index: number) => {
    const duplicates = queuePatients.filter(
      (item: any) => item.queue_number === entry.queue_number
    ).length;
    return duplicates > 1 ? index + 1 : entry.queue_number;
  };

  const getSafeWaitMinutes = (entry: any) => {
    const raw = differenceInMinutes(new Date(), new Date(entry.check_in_time));
    if (!Number.isFinite(raw) || raw < 0) return 0;
    return Math.min(raw, 24 * 60);
  };

  // Predictive prioritization algorithm
  const calculatePriorityScore = (entry: any) => {
    let score = 0;

    // Base priority from explicit priority level
    const priorityWeights = { emergency: 100, urgent: 50, high: 25, normal: 0 };
    score += priorityWeights[entry.priority] || 0;

    // Infection control isolation boost
    if (entry.notes?.includes('[ISOLATION REQUIRED]')) {
      score += 40;
    }

    // Wait time factor (longer wait = higher priority)
    const waitTimeMinutes = getSafeWaitMinutes(entry);
    score += Math.min(waitTimeMinutes * 0.5, 30); // Cap at 30 points

    // Age factor (elderly patients get slight boost)
    const age = entry.patient?.date_of_birth
      ? new Date().getFullYear() - new Date(entry.patient.date_of_birth).getFullYear()
      : 0;
    if (age > 65) score += 10;
    else if (age > 50) score += 5;

    // Appointment type priority
    const appointmentPriority = {
      emergency: 40,
      urgent_care: 30,
      follow_up: 10,
      check_up: 5,
      consultation: 5,
    };
    score += appointmentPriority[entry.appointment?.appointment_type] || 0;

    return score;
  };

  // Sort patients by predictive priority with deterministic tie-breakers
  const prioritizedPatients = [...filteredPatients].sort((a: any, b: any) => {
    const scoreA = calculatePriorityScore(a);
    const scoreB = calculatePriorityScore(b);
    if (scoreB !== scoreA) {
      return scoreB - scoreA; // Higher score = higher priority
    }
    // Tie-breaker 1: Earlier check-in time (FIFO for equal priority)
    const timeA = a.check_in_time ? new Date(a.check_in_time).getTime() : 0;
    const timeB = b.check_in_time ? new Date(b.check_in_time).getTime() : 0;
    if (timeA !== timeB) {
      return timeA - timeB;
    }
    // Tie-breaker 2: Lower queue number
    const qNumA = Number(a.queue_number) || 0;
    const qNumB = Number(b.queue_number) || 0;
    if (qNumA !== qNumB) {
      return qNumA - qNumB;
    }
    // Final tie-breaker: ID
    return String(a.id).localeCompare(String(b.id));
  });

  const isPrepCompleted = (queueId: string) => {
    return prepStatuses.some((status: any) => status.queue_entry_id === queueId);
  };

  const needsPrep = prioritizedPatients.filter((entry) => !isPrepCompleted(entry.id));
  const readyForDoctor = prioritizedPatients.filter((entry) => isPrepCompleted(entry.id));
  const visibleNeedsPrep = showAll ? needsPrep : needsPrep.slice(0, PREVIEW_ROWS);

  const patientName = (entry: any) =>
    `${entry.patient?.first_name || 'Unknown'} ${entry.patient?.last_name || 'Patient'}`;

  const renderEntry = (entry: any, position: number) => {
    const isReady = isPrepCompleted(entry.id);
    const needsIsolation = entry.notes?.includes('[ISOLATION REQUIRED]');
    const facts = [
      entry.patient?.date_of_birth &&
        `${differenceInYears(new Date(), new Date(entry.patient.date_of_birth))} yrs`,
      entry.patient?.gender,
      entry.triage_acuity && `triage ${entry.triage_acuity}`,
    ].filter(Boolean);

    return (
      <li key={entry.id}>
        <div className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="min-w-0 break-words text-base font-semibold">{patientName(entry)}</h3>
              {(entry.priority === 'emergency' || entry.priority === 'urgent') && (
                <Badge variant={entry.priority}>
                  {entry.priority === 'emergency' ? 'Emergency' : 'Urgent'}
                </Badge>
              )}
              {entry.priority === 'high' && <Badge variant="outline">High</Badge>}
              {needsIsolation && (
                <Badge variant="emergency">
                  <OctagonAlert aria-hidden="true" />
                  Isolation required
                </Badge>
              )}
              {!isReady && entry.status === 'in_prep' && <Badge variant="info">In prep</Badge>}
              {!isReady && entry.status === 'called' && <Badge variant="secondary">Called</Badge>}
            </div>

            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
              <span>Queue #{getDisplayQueueNumber(entry, prioritizedPatients.indexOf(entry))}</span>
              <span>
                MRN: <span className="identifier text-foreground">{entry.patient?.mrn}</span>
              </span>
              <span className="first-letter:uppercase">{facts.join(', ')}</span>
            </div>

            {entry.patient?.allergies && entry.patient.allergies.length > 0 && (
              <p className="flex items-start gap-1.5 text-sm font-medium text-destructive">
                <OctagonAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">
                  Allergies: {entry.patient.allergies.join(', ')}
                </span>
              </p>
            )}

            {entry.appointment?.reason_for_visit && (
              <p className="break-words text-sm">Reason: {entry.appointment.reason_for_visit}</p>
            )}

            {entry.notes && (
              <p
                className={
                  needsIsolation
                    ? 'break-words rounded-lg border border-warning-border bg-warning-subtle px-3 py-2 text-sm font-medium text-warning'
                    : 'break-words text-sm'
                }
              >
                Note: {entry.notes}
              </p>
            )}

            <p className="text-sm text-muted-foreground">
              Waiting{' '}
              <span className="font-medium tabular-nums text-foreground">
                {getSafeWaitMinutes(entry)} min
              </span>
              {entry.check_in_time && (
                <>, checked in {format(new Date(entry.check_in_time), 'HH:mm')}</>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-start gap-2 sm:flex-col sm:items-stretch">
            {!isReady && (
              <Button
                variant={position === 0 ? 'default' : 'outline'}
                className="flex-1 sm:flex-none"
                aria-label={`Start prep for ${patientName(entry)}`}
                onClick={() => setSelectedPatient(entry)}
              >
                Start prep
              </Button>
            )}
            {onRecordVitals && (
              <Button
                variant="ghost"
                className="flex-1 sm:flex-none"
                aria-label={`Record vitals for ${patientName(entry)}`}
                onClick={() => onRecordVitals(entry.patient)}
              >
                Record vitals
              </Button>
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <section aria-labelledby="patient-queue-title">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id="patient-queue-title" className="text-base font-semibold">
            Patient queue
          </h2>
          <p className="text-sm text-muted-foreground">
            Sorted by priority, isolation, wait and age
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Search the queue by name or MRN"
            placeholder="Name or MRN"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {prepStatusError && !queueError && (
        <DataError
          resource="the prep status, so ready patients may still be listed as needing prep"
          onRetry={() => void refetchPrepStatuses()}
          className="mb-3"
        />
      )}

      {queueError ? (
        <DataError resource="the patient queue" onRetry={() => void refetch()} />
      ) : isLoading ? (
        <div role="status" aria-label="Loading the patient queue" className="surface divide-y">
          {/* Same height as a real row, so nothing below moves when the queue arrives. */}
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <div
              key={row}
              className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_7rem]"
            >
              <div className="min-w-0 space-y-2.5">
                <Skeleton className="h-6 w-48 max-w-full" />
                <Skeleton className="h-4 w-64 max-w-full" />
                <Skeleton className="h-4 w-full max-w-md" />
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-4 w-40 max-w-full" />
              </div>
              <Skeleton className="h-9 touch:h-11" />
            </div>
          ))}
        </div>
      ) : prioritizedPatients.length === 0 ? (
        <div className="surface">
          {searchTerm ? (
            <EmptyState
              icon={Search}
              title={`No patient in the queue matches "${searchTerm}"`}
              action={
                <Button variant="outline" onClick={() => setSearchTerm('')}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Users}
              title="No patients in queue"
              description="Patients appear here after check-in."
            />
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {needsPrep.length > 0 ? (
            <div className="surface">
              <ul className="divide-y">{visibleNeedsPrep.map(renderEntry)}</ul>
              {needsPrep.length > visibleNeedsPrep.length && (
                <div className="border-t p-2">
                  <Button variant="ghost" className="w-full" onClick={() => setShowAll(true)}>
                    Show all {needsPrep.length} patients
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="surface">
              <EmptyState
                icon={CircleCheck}
                size="sm"
                title="Everyone in the queue is prepared"
                description="New check-ins appear here."
              />
            </div>
          )}

          {readyForDoctor.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold">
                Ready for doctor{' '}
                <span className="font-normal text-muted-foreground">{readyForDoctor.length}</span>
              </h3>
              <ul className="surface divide-y">
                {readyForDoctor.map((entry) => renderEntry(entry, -1))}
              </ul>
            </div>
          )}
        </div>
      )}

      {selectedPatient && (
        <PatientPrepModal
          patient={selectedPatient.patient}
          queueEntry={selectedPatient}
          open={!!selectedPatient}
          onClose={() => setSelectedPatient(null)}
          onComplete={() => {
            refetch();
            setSelectedPatient(null);
          }}
        />
      )}
    </section>
  );
}
