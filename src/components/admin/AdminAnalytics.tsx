import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { formatCurrency } from '@/lib/format';
import {
  useAdminStats,
  useDepartmentPerformance,
  useWeeklyAppointmentTrend,
} from '@/hooks/useAdminStats';
import { getRoleLabel, type UserRole } from '@/types/rbac';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { DataError, StatValue } from '@/components/common/DataStatus';
import {
  axisProps,
  CHART_COLOR,
  ChartPanel,
  gridProps,
  legendProps,
  tooltipProps,
} from '@/components/reports/ChartPanel';

const completionVariant = (rate: number) =>
  rate >= 80 ? 'success' : rate >= 50 ? 'warning' : 'destructive';

export function AdminAnalytics() {
  const { data: stats, isLoading, isError: statsError, refetch: refetchStats } = useAdminStats();
  const {
    data: deptPerformance,
    isError: deptError,
    refetch: refetchDept,
  } = useDepartmentPerformance();
  const {
    data: weeklyTrend = [],
    isLoading: trendLoading,
    isError: trendError,
    refetch: refetchTrend,
  } = useWeeklyAppointmentTrend();

  // When the stats query fails, every figure shows a dash rather than 0.
  const figure = (value: ReactNode) => (
    <StatValue
      isLoading={isLoading}
      isError={statsError}
      value={value ?? 0}
      resource="admin statistics"
    />
  );
  const hint = (text: ReactNode) => (stats && !statsError ? text : undefined);
  const criticalLabs = (!statsError && stats?.criticalLabOrders) || 0;
  const staffByRole = Object.entries(stats?.staffByRole ?? {});

  return (
    <div className="space-y-6">
      {statsError && <DataError resource="admin statistics" onRetry={() => void refetchStats()} />}

      {criticalLabs > 0 && (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>
            {criticalLabs} critical lab {criticalLabs === 1 ? 'order is' : 'orders are'} pending
          </AlertTitle>
          <AlertDescription>
            <Button variant="outline" size="sm" asChild className="mt-2">
              <Link to="/laboratory">Open the laboratory</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <StatGroup className="grid-cols-2 lg:grid-cols-4">
        <Stat label="Queue Waiting" value={figure(stats?.queueWaiting)} />
        <Stat label="In Service" value={figure(stats?.queueInService)} />
        <Stat label="Pending Rx" value={figure(stats?.pendingPrescriptions)} />
        <Stat
          label="Pending Labs"
          value={figure(stats?.pendingLabOrders)}
          tone={criticalLabs > 0 ? 'critical' : 'neutral'}
          hint={criticalLabs > 0 && `${criticalLabs} critical`}
        />
        <Stat
          label={stats?.appointmentMetricLabel || "Today's Appointments"}
          value={figure(stats?.todayAppointments)}
          hint={hint(stats?.appointmentMetricSubtitle)}
        />
        <Stat label="Bed Occupancy" value={figure(`${stats?.bedOccupancy ?? 0}%`)} />
        <Stat
          label="Total Patients"
          value={figure(stats?.totalPatients)}
          hint={hint(stats?.patientGrowthLabel)}
        />
        <Stat
          label="Monthly Revenue"
          value={figure(formatCurrency(stats?.monthlyRevenue, { fractionDigits: 0 }))}
          hint={hint(`${formatCurrency(stats?.pendingAmount, { fractionDigits: 0 })} unpaid`)}
        />
      </StatGroup>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ChartPanel
            title="This week's appointments"
            resource="this week's appointments"
            isLoading={trendLoading}
            isError={trendError}
            onRetry={() => void refetchTrend()}
            isEmpty={weeklyTrend.length === 0}
            empty="No appointment data this week"
            height={200}
            table={{
              columns: ['Day', 'Scheduled', 'Completed'],
              rows: weeklyTrend.map((day) => [day.day, day.scheduled, day.completed]),
            }}
          >
            {(R) => (
              <R.BarChart data={weeklyTrend}>
                <R.CartesianGrid {...gridProps} />
                <R.XAxis dataKey="day" {...axisProps} />
                <R.YAxis allowDecimals={false} width={32} {...axisProps} />
                <R.Tooltip {...tooltipProps} />
                <R.Legend {...legendProps} />
                <R.Bar
                  dataKey="scheduled"
                  name="Scheduled"
                  fill={CHART_COLOR.appointments}
                  maxBarSize={28}
                  radius={[4, 4, 0, 0]}
                />
                <R.Bar
                  dataKey="completed"
                  name="Completed"
                  fill={CHART_COLOR.completed}
                  maxBarSize={28}
                  radius={[4, 4, 0, 0]}
                />
              </R.BarChart>
            )}
          </ChartPanel>
        </div>

        <section className="surface min-w-0">
          <div className="flex items-baseline justify-between gap-4 border-b px-4 py-3">
            <h2 className="text-base font-semibold">Staff by role</h2>
            {stats && !statsError && (
              <p className="text-sm tabular-nums text-muted-foreground">
                {stats.activeStaff} active
              </p>
            )}
          </div>
          {statsError ? (
            <div className="p-4">
              <DataError resource="staff by role" onRetry={() => void refetchStats()} />
            </div>
          ) : isLoading ? (
            <div className="space-y-3 p-4" role="status" aria-label="Loading staff by role">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-full" />
            </div>
          ) : staffByRole.length > 0 ? (
            <dl className="divide-y text-sm">
              {staffByRole.map(([role, count]) => (
                <div key={role} className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="min-w-0 break-words">{getRoleLabel(role as UserRole) ?? role}</dt>
                  <dd className="font-medium tabular-nums">{count}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="p-4 text-sm text-muted-foreground">No staff data</p>
          )}
        </section>
      </div>

      {deptError && (
        <DataError resource="department performance" onRetry={() => void refetchDept()} />
      )}

      {!deptError && deptPerformance && deptPerformance.length > 0 && (
        <section className="surface min-w-0">
          <h2 className="border-b px-4 py-3 text-base font-semibold">Departments today</h2>
          <ul className="divide-y text-sm">
            {deptPerformance.map((dept) => (
              <li
                key={dept.department}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2.5"
              >
                <h3 className="min-w-0 break-words text-sm font-medium">{dept.department}</h3>
                {dept.patientsToday === 0 ? (
                  <p className="text-muted-foreground">No patients today</p>
                ) : (
                  <p className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums text-muted-foreground">
                    <span>
                      {dept.patientsToday} {dept.patientsToday === 1 ? 'patient' : 'patients'}
                    </span>
                    <span>{dept.avgWaitTime} min average wait</span>
                    <Badge variant={completionVariant(dept.completionRate)}>
                      {dept.completionRate}% completed
                    </Badge>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
