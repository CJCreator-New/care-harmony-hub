import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { formatDistanceToNowStrict } from 'date-fns';

import { DataError, displayStat } from '@/components/common/DataStatus';
import { StockBlock } from '@/components/inventory/StockBlock';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import {
  PrescriptionItemLines,
  SafetyAlertBadges,
} from '@/components/pharmacy/PrescriptionSummary';
import { priorityOf, sortPrescriptionQueue } from '@/components/pharmacy/prescriptionOrder';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useHospitalRefillRequests } from '@/hooks/useRefillRequests';
import {
  usePrescriptions,
  usePrescriptionsRealtime,
  usePrescriptionStats,
} from '@/lib/hooks/pharmacy';

const VISIBLE_PRESCRIPTIONS = 10;

const preloadPharmacy = () => {
  void import('@/pages/pharmacy/PharmacyPage');
};

export function PharmacistDashboard() {
  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
    refetch: refetchStats,
  } = usePrescriptionStats();
  const {
    data: prescriptions,
    isLoading: rxLoading,
    isError: rxError,
    refetch: refetchRx,
  } = usePrescriptions();
  const refills = useHospitalRefillRequests('pending');

  // Enable realtime updates
  usePrescriptionsRealtime();

  const pharmacyStat = (value: number | undefined) =>
    displayStat({ isLoading: statsLoading, isError: statsError, value });

  // One that waits for the prescriber needs nobody here.
  const queue = sortPrescriptionQueue(
    (prescriptions?.rows ?? []).filter(({ status }) => status !== 'pending_clarification')
  );
  const alerts = queue.filter(
    ({ allergy_alerts, drug_interactions }) => allergy_alerts?.length || drug_interactions?.length
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          statsError
            ? 'Prescription counts unavailable'
            : stats
              ? `${stats.toCheck} to check, ${stats.toDispense} to dispense`
              : 'Counting prescriptions'
        }
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/pharmacy?tab=refills">
                Refill requests{!!refills.data?.length && ` (${refills.data.length})`}
              </Link>
            </Button>
            <Button asChild>
              <Link to="/pharmacy" onMouseEnter={preloadPharmacy} onFocus={preloadPharmacy}>
                Open pharmacy
              </Link>
            </Button>
          </>
        }
      />

      <section aria-labelledby="queue-heading">
        <h2 id="queue-heading" className="mb-3 text-base font-semibold">
          Prescription queue
        </h2>

        {rxError ? (
          <DataError resource="prescriptions" onRetry={() => refetchRx()} />
        ) : rxLoading ? (
          <div role="status" aria-label="Loading prescriptions" className="surface divide-y">
            {Array.from({ length: 5 }, (_, row) => (
              <div key={row} className="flex items-center gap-4 p-4">
                <Skeleton className="h-6 w-20" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
                <Skeleton className="h-8 w-28" />
              </div>
            ))}
          </div>
        ) : queue.length > 0 ? (
          <>
            <ul className="surface divide-y">
              {queue.slice(0, VISIBLE_PRESCRIPTIONS).map((rx) => {
                const patient = `${rx.patient?.first_name ?? ''} ${rx.patient?.last_name ?? ''}`;
                return (
                  <li
                    key={rx.id}
                    className="flex flex-wrap items-start gap-x-4 gap-y-2 p-4 text-sm"
                  >
                    <span className="w-24">
                      <PriorityBadge priority={priorityOf(rx)} />
                    </span>
                    <div className="min-w-0 flex-1 basis-44">
                      <p className="break-words font-medium">{patient}</p>
                      <p className="identifier text-muted-foreground">{rx.patient?.mrn}</p>
                    </div>
                    <div className="min-w-0 flex-1 basis-52 space-y-1.5">
                      <SafetyAlertBadges prescription={rx} />
                      <PrescriptionItemLines items={rx.items} />
                    </div>
                    <p className="w-28 min-w-0 text-muted-foreground">
                      {formatDistanceToNowStrict(new Date(rx.created_at), { addSuffix: true })}
                    </p>
                    <div className="flex w-full min-w-0 sm:w-36 sm:justify-end">
                      <Button size="sm" variant="outline" asChild>
                        <Link to={`/pharmacy?prescription=${rx.id}`}>
                          {rx.status === 'pending' ? 'Review' : 'Dispense'}
                          <span className="sr-only"> for {patient}</span>
                        </Link>
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {queue.length > VISIBLE_PRESCRIPTIONS && (
              <p className="mt-3 text-sm text-muted-foreground">
                {VISIBLE_PRESCRIPTIONS} of {queue.length} shown.{' '}
                <Link to="/pharmacy" className="text-primary hover:underline">
                  View all prescriptions
                </Link>
              </p>
            )}
          </>
        ) : (
          <div className="surface">
            <EmptyState
              icon={CheckCircle2}
              title="No prescriptions to check or dispense"
              description="A prescription appears here as soon as a doctor signs it."
            />
          </div>
        )}
      </section>

      {/* Below a list of unknown length: shown once the list has its height. */}
      <div hidden={rxLoading} className="space-y-6">
        <section aria-label="Pharmacy figures" className="space-y-3">
          {statsError && <DataError resource="pharmacy figures" onRetry={() => refetchStats()} />}
          {refills.isError && (
            <DataError resource="refill requests" onRetry={() => refills.refetch()} />
          )}
          <StatGroup>
            <Stat label="To check" value={pharmacyStat(stats?.toCheck)} />
            <Stat label="To dispense" value={pharmacyStat(stats?.toDispense)} />
            <Stat
              label="With an alert"
              value={displayStat({ isLoading: rxLoading, isError: rxError, value: alerts })}
              hint="Allergy or interaction"
              tone={alerts ? 'critical' : 'neutral'}
            />
            <Stat label="Dispensed today" value={pharmacyStat(stats?.dispensedToday)} />
          </StatGroup>
        </section>

        <StockBlock />
      </div>
    </div>
  );
}
