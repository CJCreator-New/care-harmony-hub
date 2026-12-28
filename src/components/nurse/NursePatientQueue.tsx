import { useState } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { CircleCheck, OctagonAlert, Search, Users } from 'lucide-react';
import {
  isEmergencyBypass,
  needsIsolation,
  peopleAhead,
  queueReason,
  useActiveQueue,
  useQueueRealtime,
  type QueueEntry,
} from '@/hooks/useQueue';
import { DataError } from '@/components/common/DataStatus';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { SearchField } from '@/components/patients/SearchField';
import { useEveryMinute } from '@/components/queue/useEveryMinute';
import { formatWait, minutesWaited } from '@/components/queue/waitTime';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { AllergyLine } from './AllergyLine';

/** Rows shown before "Show all", so the sections below stay reachable on a phone. */
const PREVIEW_ROWS = 10;

const nameOf = (entry: QueueEntry) =>
  (entry.patient && fullName(entry.patient)) || 'Unknown patient';

const matches = (entry: QueueEntry, term: string) =>
  [nameOf(entry), entry.patient?.mrn ?? '', `#${entry.queue_number}`].some((text) =>
    text.toLowerCase().includes(term.trim().toLowerCase())
  );

const isPrepared = (entry: QueueEntry) => !!entry.prep?.some((prep) => prep.ready_for_doctor);

interface NursePatientQueueProps {
  onStartPrep: (entry: QueueEntry) => void;
  onRecordVitals: (patient: NonNullable<QueueEntry['patient']>) => void;
}

/** The nurse's worklist: who is waiting to be prepared, in the order doctors see them. */
export function NursePatientQueue({ onStartPrep, onRecordVitals }: NursePatientQueueProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [showAll, setShowAll] = useState(false);
  const { data, isLoading, isError, refetch } = useActiveQueue();
  useQueueRealtime();
  useEveryMinute();

  const waiting = (data ?? []).filter((entry) => entry.status !== 'in_service');
  const found = waiting.filter((entry) => matches(entry, searchTerm));
  const toPrepare = found.filter((entry) => !isPrepared(entry));
  const ready = found.filter(isPrepared);
  const shown = showAll ? toPrepare : toPrepare.slice(0, PREVIEW_ROWS);

  const renderEntry = (entry: QueueEntry, isNext: boolean) => {
    const name = nameOf(entry);
    const reason = queueReason(entry) || entry.appointment?.reason_for_visit;
    const ahead = peopleAhead(entry, waiting);
    // Emergency bypass: intake is skipped, so nothing may stand between the patient and the doctor.
    const skipsPrep = isEmergencyBypass(entry);

    return (
      <li
        key={entry.id}
        className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto]"
      >
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="min-w-0 break-words text-base font-semibold">{name}</h3>
            {(entry.priority === 'emergency' || entry.priority === 'urgent') && (
              <Badge variant={entry.priority}>
                {entry.priority === 'emergency' ? 'Emergency' : 'Urgent'}
              </Badge>
            )}
            {entry.priority === 'high' && <Badge variant="outline">High</Badge>}
            {needsIsolation(entry) && (
              <Badge variant="emergency">
                <OctagonAlert aria-hidden="true" />
                Isolation required
              </Badge>
            )}
            {entry.status === 'called' && <Badge variant="secondary">Called</Badge>}
          </div>

          <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
            <span>Token #{entry.queue_number}</span>
            <span className="identifier text-foreground">{entry.patient?.mrn}</span>
            <span>{ageAndSex(entry.patient?.date_of_birth, entry.patient?.gender)}</span>
          </p>

          <AllergyLine allergies={entry.patient?.allergies} />
          {skipsPrep && (
            <p className="text-sm font-semibold text-destructive">
              Emergency bypass: straight to the doctor, no preparation
            </p>
          )}
          {reason && <p className="break-words text-sm">{reason}</p>}

          <p className="text-sm text-muted-foreground">
            Waiting{' '}
            <span className="font-medium tabular-nums text-foreground">
              {formatWait(minutesWaited(entry.check_in_time))}
            </span>
            , since {format(new Date(entry.check_in_time), 'HH:mm')}
            {ahead > 0 && `, ${ahead} ahead`}
          </p>
        </div>

        <div className="flex flex-wrap items-start gap-2 sm:flex-col sm:items-stretch">
          {!skipsPrep && !isPrepared(entry) && (
            <Button
              variant={isNext ? 'default' : 'outline'}
              className="w-full"
              aria-label={`Start prep for ${name}`}
              onClick={() => onStartPrep(entry)}
            >
              Start prep
            </Button>
          )}
          <Button
            variant={skipsPrep ? 'outline' : 'ghost'}
            className="flex-1 sm:flex-none"
            aria-label={`Record vitals for ${name}`}
            onClick={() => entry.patient && onRecordVitals(entry.patient)}
          >
            Record vitals
          </Button>
          <Button variant="ghost" className="flex-1 sm:flex-none" asChild>
            <Link
              to={`/hospital/nurse/medications?patient=${entry.patient_id}`}
              aria-label={`Medicines due for ${name}`}
            >
              Medicines due
            </Link>
          </Button>
        </div>
      </li>
    );
  };

  const nextId = toPrepare.find((entry) => !isEmergencyBypass(entry))?.id;

  return (
    <section aria-labelledby="patient-queue-title">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id="patient-queue-title" className="text-base font-semibold">
            To prepare
          </h2>
          <p className="text-sm text-muted-foreground">
            Emergencies first, then priority, then token
          </p>
        </div>
        <div className="w-full sm:w-64">
          <SearchField
            label="Search the queue by name, MRN or token"
            placeholder="Name, MRN or token"
            value={searchTerm}
            onChange={setSearchTerm}
          />
        </div>
      </div>

      {isError && (
        <DataError
          resource={data ? 'the latest queue, so this list may be old' : 'the patient queue'}
          onRetry={() => void refetch()}
          className="mb-3"
        />
      )}
      {isLoading ? (
        <div role="status" aria-label="Loading the patient queue" className="surface divide-y">
          {/* Same height as a real row, so nothing below moves when the queue arrives. */}
          {[0, 1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_8rem]"
            >
              <div className="min-w-0 space-y-2.5">
                <Skeleton className="h-6 w-48 max-w-full" />
                <Skeleton className="h-4 w-64 max-w-full" />
                <Skeleton className="h-4 w-full max-w-md" />
                <Skeleton className="h-4 w-40 max-w-full" />
              </div>
              <Skeleton className="h-24" />
            </div>
          ))}
        </div>
      ) : !data ? null : found.length === 0 ? (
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
              title="No patients in the queue"
              description="Patients appear here after check-in."
            />
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="surface">
            {toPrepare.length > 0 ? (
              <ul className="divide-y">
                {shown.map((entry) => renderEntry(entry, entry.id === nextId))}
              </ul>
            ) : (
              <EmptyState
                icon={CircleCheck}
                size="sm"
                title="Everyone in the queue is prepared"
                description="New check-ins appear here."
              />
            )}
            {toPrepare.length > shown.length && (
              <div className="border-t p-2">
                <Button variant="ghost" className="w-full" onClick={() => setShowAll(true)}>
                  Show all {toPrepare.length} patients
                </Button>
              </div>
            )}
          </div>

          {ready.length > 0 && (
            <div>
              <h2 className="mb-2 text-base font-semibold">
                Ready for the doctor{' '}
                <span className="text-sm font-normal text-muted-foreground">{ready.length}</span>
              </h2>
              <ul className="surface divide-y">
                {ready.map((entry) => renderEntry(entry, false))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
