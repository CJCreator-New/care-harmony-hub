import { formatDistanceToNowStrict } from 'date-fns';
import { Link } from 'react-router-dom';

import { DataError } from '@/components/common/DataStatus';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { isReadyForDoctor, useActiveQueue, type QueueEntry } from '@/hooks/useQueue';
import { useWaitingOrders, type WaitingOrders } from '@/hooks/useWaitingOrders';
import { useDischarges, waitsFor, type DischargePart } from '@/modules/discharge-pipeline';
import { decideRouteAccess, type UserRole } from '@/modules/rbac';

const TEAM: Partial<Record<UserRole, string>> = {
  nurse: 'Nurses',
  doctor: 'Doctors',
  lab_technician: 'Laboratory',
  pharmacist: 'Pharmacy',
  receptionist: 'Front desk',
};

const DISCHARGE_STEPS: { name: string; team: UserRole; part: DischargePart }[] = [
  { name: 'Discharges to sign again', team: 'doctor', part: 'doctor' },
  { name: 'Discharges: medicines to clear', team: 'pharmacist', part: 'pharmacy' },
  { name: 'Discharges: bills to clear', team: 'receptionist', part: 'billing' },
  { name: 'Patients to release', team: 'nurse', part: 'nurse' },
];

const oldest = (times: string[]) =>
  times.length ? times.reduce((a, b) => (a < b ? a : b)) : undefined;

/** Patients in the queue, between the front desk, the nurse and the doctor. */
function useWaitingPatients(): WaitingOrders[] {
  const queue = useActiveQueue();
  const stage = (name: string, team: UserRole, test: (entry: QueueEntry) => boolean) => {
    const entries = queue.data?.filter((entry) => entry.status !== 'in_service' && test(entry));
    return {
      name,
      team,
      path: '/queue',
      count: entries?.length,
      since: entries && oldest(entries.map((entry) => entry.check_in_time)),
      isLoading: queue.isLoading,
      isError: queue.isError,
      refetch: () => void queue.refetch(),
    };
  };
  return [
    stage('Patients to prepare', 'nurse', (entry) => !isReadyForDoctor(entry)),
    stage('Patients ready for a doctor', 'doctor', isReadyForDoctor),
  ];
}

/** Rendered only for roles that take part in discharges: the others cannot read them. */
function DischargeRows() {
  const discharges = useDischarges();
  // The discharge page says what is missing. Without the update there is nothing to count here.
  if (discharges.isSetupMissing) return null;
  return DISCHARGE_STEPS.map(({ name, team, part }) => {
    const waiting = discharges.open?.filter((discharge) => waitsFor(discharge).includes(part));
    return (
      <WaitingRow
        key={part}
        name={name}
        team={team}
        path="/workflow/discharge"
        count={waiting?.length}
        since={waiting && oldest(waiting.map((discharge) => discharge.updated_at))}
        isLoading={discharges.isLoading}
        isError={discharges.isError}
      />
    );
  });
}

function WaitingRow({
  name,
  team,
  path,
  count,
  since,
  isLoading,
  isError,
}: Omit<WaitingOrders, 'refetch'>) {
  const { primaryRole } = useAuth();
  const canOpen = decideRouteAccess(path, primaryRole).allowed;
  return (
    <li className="relative flex items-center justify-between gap-4 px-4 py-3 has-[a]:transition-colors has-[a]:duration-press has-[a]:hover:bg-muted">
      <div className="min-w-0 text-sm">
        <p className="flex flex-wrap items-center gap-2">
          {canOpen ? (
            <Link
              to={path}
              className="break-words font-medium after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
            >
              {name}
            </Link>
          ) : (
            <span className="break-words font-medium">{name}</span>
          )}
          {team === primaryRole && <Badge variant="info">Your team</Badge>}
        </p>
        <p className="text-muted-foreground">
          {TEAM[team]}
          {!!count && since && `, longest wait ${formatDistanceToNowStrict(new Date(since))}`}
        </p>
      </div>
      {isError ? (
        <span className="shrink-0 text-sm text-destructive">Could not load</span>
      ) : isLoading || count === undefined ? (
        <Skeleton className="h-6 w-8 shrink-0" />
      ) : (
        <span
          className={`shrink-0 text-xl tabular-nums ${count > 0 ? 'font-semibold' : 'text-muted-foreground'}`}
        >
          {count}
        </span>
      )}
    </li>
  );
}

/** Where patients and orders wait between one team and the next, in the order of a visit. */
export function WaitingWork() {
  const { primaryRole } = useAuth();
  const waiting = [...useWaitingPatients(), ...useWaitingOrders()];
  const failed = waiting.filter((row) => row.isError);

  return (
    <section aria-labelledby="waiting-work" className="space-y-3">
      <h2 id="waiting-work" className="text-base font-semibold">
        Where patients and orders are waiting
      </h2>
      {failed.length > 0 && (
        <DataError
          resource={failed.length === 1 ? failed[0].name.toLowerCase() : 'some of these numbers'}
          onRetry={() => failed.forEach((row) => row.refetch())}
        />
      )}
      <ul className="surface divide-y overflow-hidden">
        {waiting.map(({ refetch: _refetch, ...row }) => (
          <WaitingRow key={row.name} {...row} />
        ))}
        {decideRouteAccess('/workflow/discharge', primaryRole).allowed && <DischargeRows />}
      </ul>
    </section>
  );
}
