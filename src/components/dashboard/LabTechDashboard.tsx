import { CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';

import { DataError, displayStat } from '@/components/common/DataStatus';
import { labCounts } from '@/components/lab/labCounts';
import { needsReadBack, OPEN_STATUSES, READ_BACK_MINUTES } from '@/components/lab/labOrder';
import { LabWorklist } from '@/components/lab/LabWorklist';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { SkeletonTable } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useLabOrderStats, useLabWorklist } from '@/hooks/useLabOrders';

const VISIBLE_ORDERS = 10;

/** The same rows and dialogs as the laboratory page, cut to what comes first. */
export function LabTechDashboard() {
  const stats = useLabOrderStats();
  const worklist = useLabWorklist();
  const toDo = worklist.data?.orders.filter(
    (order) => needsReadBack(order) || OPEN_STATUSES.includes(order.status)
  );
  const unread = worklist.data?.orders.filter(needsReadBack).length;
  const figure = (value: number | undefined) =>
    displayStat({ isLoading: stats.isPending, isError: stats.isError, value });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          stats.isError ? 'The counts could not be loaded' : stats.data && labCounts(stats.data)
        }
        descriptionPending={stats.isPending}
        actions={
          <Button asChild>
            <Link to="/laboratory">Open the laboratory</Link>
          </Button>
        }
      />

      <section aria-labelledby="lab-to-do" className="space-y-3">
        <h2 id="lab-to-do" className="text-base font-semibold">
          To do now
        </h2>
        {worklist.isError ? (
          <DataError resource="lab orders" onRetry={() => void worklist.refetch()} />
        ) : !toDo ? (
          <div role="status" aria-label="Loading lab orders">
            <SkeletonTable rows={5} columns={5} />
          </div>
        ) : toDo.length > 0 ? (
          <>
            <LabWorklist orders={toDo} limit={VISIBLE_ORDERS} />
            {toDo.length > VISIBLE_ORDERS && (
              <p className="text-sm text-muted-foreground">
                {VISIBLE_ORDERS} of {toDo.length} shown.{' '}
                <Link to="/laboratory" className="text-primary hover:underline">
                  See all in the laboratory
                </Link>
              </p>
            )}
          </>
        ) : (
          <EmptyState
            className="surface"
            icon={CheckCircle2}
            title="No open lab orders"
            description="A test appears here as soon as a doctor orders it."
          />
        )}
      </section>

      {/* Below a list of unknown length: shown once the list has its height. */}
      <StatGroup aria-label="Lab figures" hidden={worklist.isPending}>
        <Stat
          label="Critical, not read back"
          value={displayStat({
            isLoading: worklist.isPending,
            isError: worklist.isError,
            value: unread,
          })}
          hint={`A doctor should hear it within ${READ_BACK_MINUTES} min`}
          tone={unread ? 'critical' : 'neutral'}
        />
        <Stat label="To collect" value={figure(stats.data?.pending)} />
        <Stat label="Waiting for result" value={figure(stats.data?.inProgress)} />
        <Stat label="Finished today" value={figure(stats.data?.completedToday)} />
      </StatGroup>
    </div>
  );
}
