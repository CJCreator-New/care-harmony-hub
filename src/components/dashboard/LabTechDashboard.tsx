import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { differenceInYears, formatDistanceToNowStrict } from 'date-fns';
import { toast } from 'sonner';

import { DataError, displayStat } from '@/components/common/DataStatus';
import { CriticalValueAlert } from '@/components/lab/CriticalValueAlert';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { byUrgencyThenAge, urgencyRank } from '@/components/lab/priorityOrder';
import { LabAutomationPanel } from '@/components/laboratory/LabAutomationPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useUpdateLabOrder } from '@/hooks/useLabOrders';
import { useLabTechStats, usePendingLabOrders } from '@/hooks/usePharmacyLabStats';

const VISIBLE_ORDERS = 10;

const STATUS_LABEL: Record<string, string> = {
  pending: 'To collect',
  collected: 'Sample collected',
  sample_collected: 'Sample collected',
  in_progress: 'In analysis',
};

function ageOf(dob: string | undefined) {
  const date = dob ? new Date(dob) : null;
  return date && !isNaN(date.getTime()) ? `${differenceInYears(new Date(), date)} yrs` : null;
}

export function LabTechDashboard() {
  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
    refetch: refetchStats,
  } = useLabTechStats();
  const {
    data: pendingOrders,
    isLoading: ordersLoading,
    isError: ordersError,
    refetch: refetchOrders,
  } = usePendingLabOrders();
  const updateLabOrder = useUpdateLabOrder();
  // Counts are only shown from a successful result; a failed query is never zero.
  const countOf = (value: number | undefined) =>
    displayStat({ isLoading: statsLoading, isError: statsError, value });

  const moveTo = async (
    orderId: string,
    status: 'sample_collected' | 'in_progress',
    done: string
  ) => {
    try {
      await updateLabOrder.mutateAsync({ id: orderId, updates: { status } });
      toast.success(done);
    } catch {
      toast.error('Status not updated. Try again.');
    }
  };

  const urgent = stats?.urgent ?? 0;
  const critical = stats?.critical ?? 0;
  // Sorted before the cut, so an urgent order is never the one that is left out.
  const orders = [...((pendingOrders ?? []) as any[])].sort(byUrgencyThenAge);
  const orderCount = orders.length;
  // The stats query counts only the "urgent" level. An emergency order must not read as "none".
  const emergencies = orders.filter((order) => urgencyRank(order.priority) === 0).length;

  return (
    <div className="space-y-6">
      <CriticalValueAlert />

      <PageHeader
        title="Dashboard"
        description={
          statsError
            ? 'Order counts unavailable'
            : stats
              ? `${critical} critical ${critical === 1 ? 'value' : 'values'} not yet notified, ${stats.pending} to collect, ${stats.collected + stats.inProgress} in progress`
              : 'Counting orders'
        }
        actions={
          <Button asChild>
            <Link to="/laboratory">Open lab worklist</Link>
          </Button>
        }
      />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Order queue</TabsTrigger>
          <TabsTrigger value="automation">
            Lab automation
            {critical > 0 && <Badge variant="destructive">{critical} critical</Badge>}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <section aria-labelledby="active-orders-heading">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="active-orders-heading" className="text-base font-semibold">
                Active lab orders
              </h2>
              {!statsError && !statsLoading && (
                <p className="text-sm text-muted-foreground">
                  {urgent + emergencies === 0 ? (
                    'No urgent orders'
                  ) : (
                    <span className="font-medium text-warning">
                      {[emergencies && `${emergencies} emergency`, urgent && `${urgent} urgent`]
                        .filter(Boolean)
                        .join(', ')}{' '}
                      {urgent + emergencies === 1 ? 'order' : 'orders'}
                    </span>
                  )}
                </p>
              )}
            </div>
            {statsError && (
              <DataError resource="urgent orders" onRetry={() => refetchStats()} className="mb-3" />
            )}

            {ordersError ? (
              <DataError resource="lab orders" onRetry={() => refetchOrders()} />
            ) : ordersLoading ? (
              <div role="status" aria-label="Loading lab orders" className="surface divide-y">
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
            ) : orderCount > 0 ? (
              <>
                <ul className="surface divide-y">
                  {orders.slice(0, VISIBLE_ORDERS).map((order) => {
                    const age = ageOf(order.patient?.date_of_birth);
                    const patient = `${order.patient?.first_name ?? ''} ${order.patient?.last_name ?? ''}`;
                    const forOrder = (
                      <span className="sr-only">
                        {' '}
                        for {order.test_name}, {patient}
                      </span>
                    );
                    return (
                      <li
                        key={order.id}
                        className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-sm"
                      >
                        <span className="flex w-24 flex-wrap gap-1">
                          <PriorityBadge priority={order.priority} />
                          {order.is_critical && <Badge variant="emergency">Critical</Badge>}
                        </span>
                        <div className="min-w-0 flex-1 basis-44">
                          <p className="break-words font-medium">{patient}</p>
                          <p className="text-muted-foreground">
                            <span className="identifier">{order.patient?.mrn}</span>
                            {age && <span className="ml-2">{age}</span>}
                          </p>
                        </div>
                        <div className="min-w-0 flex-1 basis-44">
                          <p className="break-words font-medium">{order.test_name}</p>
                          <p className="text-muted-foreground">
                            {STATUS_LABEL[order.status] ?? order.status}
                            {order.specimen_type && `, ${order.specimen_type}`}
                          </p>
                        </div>
                        <p className="w-28 min-w-0 text-muted-foreground">
                          {formatDistanceToNowStrict(new Date(order.created_at), {
                            addSuffix: true,
                          })}
                        </p>
                        <div className="flex w-full min-w-0 sm:w-36 sm:justify-end">
                          {order.status === 'pending' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                moveTo(order.id, 'sample_collected', 'Sample collected')
                              }
                              disabled={updateLabOrder.isPending}
                            >
                              Collect sample
                              {forOrder}
                            </Button>
                          ) : order.status === 'in_progress' ? (
                            <Button size="sm" variant="outline" asChild>
                              <Link to="/laboratory?tab=in_progress">
                                Enter results
                                {forOrder}
                              </Link>
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => moveTo(order.id, 'in_progress', 'Analysis started')}
                              disabled={updateLabOrder.isPending}
                            >
                              Start analysis
                              {forOrder}
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {orderCount > VISIBLE_ORDERS && (
                  <p className="mt-3 text-sm text-muted-foreground">
                    {VISIBLE_ORDERS} of {orderCount} shown.{' '}
                    <Link to="/laboratory" className="text-primary hover:underline">
                      View all orders
                    </Link>
                  </p>
                )}
              </>
            ) : (
              <div className="surface">
                <EmptyState
                  icon={CheckCircle2}
                  title="All caught up!"
                  description="No pending lab orders"
                />
              </div>
            )}
          </section>

          {/* Below a list of unknown length: shown once the list has its height. */}
          <section aria-label="Lab figures" hidden={ordersLoading} className="space-y-2">
            <StatGroup>
              <Stat
                label="Critical Values"
                value={countOf(stats?.critical)}
                hint="Not yet notified"
                tone={critical > 0 ? 'critical' : 'neutral'}
              />
              <Stat
                label="Pending Orders"
                value={countOf(stats?.pending)}
                hint="Awaiting collection"
              />
              <Stat
                label="In Progress"
                value={countOf(stats ? stats.collected + stats.inProgress : undefined)}
                hint="Collected or in analysis"
              />
              <Stat label="Completed Today" value={countOf(stats?.completedToday)} />
            </StatGroup>
            {stats && !statsError && (
              <p className="text-sm text-muted-foreground">
                Tests ordered today: {stats.bloodTests} blood, {stats.urineAnalysis} urine,{' '}
                {stats.other} other
              </p>
            )}
          </section>
        </TabsContent>

        <TabsContent value="automation">
          <LabAutomationPanel />
        </TabsContent>
      </Tabs>
    </div>
  );
}
