import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DataStatus } from '@/components/common/DataStatus';
import { CheckCircle2 } from 'lucide-react';
import { useBottleneckDetection } from '@/hooks/useBottleneckDetection';

const SEVERITY = {
  critical: { variant: 'emergency', label: 'Critical' },
  high: { variant: 'urgent', label: 'High' },
  medium: { variant: 'outline', label: 'Medium' },
  low: { variant: 'low', label: 'Low' },
} as const;

/** "Up by 4.2%". Nothing when the trend is missing. */
function trendHint(trend: number | null | undefined, unit: string, up: string, down: string) {
  if (typeof trend !== 'number') return undefined;
  if (trend === 0) return 'No change';
  return `${trend > 0 ? up : down} by ${Math.abs(trend).toFixed(unit === '%' ? 1 : 0)}${unit}`;
}

const asPercent = (fraction: number | null | undefined) =>
  typeof fraction === 'number' ? `${(fraction * 100).toFixed(1)}%` : 'No data';

export function WorkflowPerformanceMonitor() {
  const { profile } = useAuth();

  const {
    data: metrics,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['workflow-metrics', profile?.hospital_id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_workflow_performance_metrics', {
        hospital_id_param: profile?.hospital_id,
      });
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.hospital_id,
    refetchInterval: 30000,
  });

  const bottleneckQuery = useBottleneckDetection();
  const bottlenecks = bottleneckQuery.data ?? [];

  const rolePerformanceQuery = useQuery({
    queryKey: ['role-performance', profile?.hospital_id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_role_performance_stats', {
        hospital_id_param: profile?.hospital_id,
      });
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.hospital_id,
  });

  const rolePerformance: any[] = rolePerformanceQuery.data ?? [];

  return (
    <div className="space-y-6">
      <section aria-labelledby="bottlenecks-title">
        <h2 id="bottlenecks-title" className="text-base font-semibold">
          Bottlenecks
        </h2>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">
          Stages where the average wait passed 30 minutes in the last 24 hours.
        </p>
        <DataStatus
          isLoading={bottleneckQuery.isLoading}
          isError={bottleneckQuery.isError}
          resource="bottlenecks"
          onRetry={() => void bottleneckQuery.refetch()}
        >
          {bottlenecks.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="No bottlenecks detected" size="sm" />
          ) : (
            <ul className="surface divide-y">
              {bottlenecks.map((item, index) => {
                const severity = SEVERITY[item.severity] ?? SEVERITY.low;
                return (
                  <li
                    key={`${item.stage_name}-${index}`}
                    className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 p-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold first-letter:uppercase">
                          {item.stage_name.replace(/_/g, ' ')}
                        </h3>
                        <Badge variant={severity.variant}>{severity.label}</Badge>
                      </div>
                      <p className="text-sm">{item.recommendation}</p>
                    </div>
                    <p className="text-sm tabular-nums text-muted-foreground">
                      {item.queue_length} waiting, {Math.round(item.avg_wait_time)} min on average
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </DataStatus>
      </section>

      <section aria-labelledby="role-performance-title">
        <h2 id="role-performance-title" className="mb-3 text-base font-semibold">
          Tasks completed by role
        </h2>
        <DataStatus
          isLoading={rolePerformanceQuery.isLoading}
          isError={rolePerformanceQuery.isError}
          resource="role performance"
          onRetry={() => void rolePerformanceQuery.refetch()}
        >
          {rolePerformance.length === 0 ? (
            <p className="text-sm text-muted-foreground">No completed tasks to compare yet.</p>
          ) : (
            <div className="surface overflow-hidden">
              <Table scrollLabel="Completion figures">
                <TableHeader>
                  <TableRow>
                    <TableHead>Role</TableHead>
                    <TableHead className="text-right">Completed</TableHead>
                    <TableHead className="text-right">Completion rate</TableHead>
                    <TableHead className="text-right">Average time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rolePerformance.map((role) => (
                    <TableRow key={role.role}>
                      <TableCell className="font-medium first-letter:uppercase">
                        {role.role.replace(/_/g, ' ')}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {role.completed_tasks}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {role.completion_rate.toFixed(1)}%
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {role.avg_time.toFixed(0)} min
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DataStatus>
      </section>

      <section aria-labelledby="workflow-figures-title">
        <h2 id="workflow-figures-title" className="mb-3 text-base font-semibold">
          Workflow figures, compared with last week
        </h2>
        <DataStatus
          isLoading={isLoading}
          isError={isError}
          resource="workflow figures"
          onRetry={() => void refetch()}
        >
          <StatGroup>
            <Stat
              label="Tasks completed"
              value={asPercent(metrics?.task_completion_rate)}
              hint={trendHint(metrics?.completion_trend, '%', 'Up', 'Down')}
            />
            <Stat
              label="Average time per task"
              value={
                typeof metrics?.avg_completion_time === 'number'
                  ? `${metrics.avg_completion_time.toFixed(0)} min`
                  : 'No data'
              }
              hint={trendHint(metrics?.time_trend, ' min', 'Slower', 'Faster')}
            />
            <Stat label="Staff working now" value={metrics?.active_staff_count ?? 'No data'} />
            <Stat
              label="Assigned automatically"
              value={metrics?.auto_assigned_today ?? 'No data'}
              hint="Today"
            />
            <Stat
              label="Time saved"
              value={
                typeof metrics?.time_saved_minutes === 'number'
                  ? `${metrics.time_saved_minutes} min`
                  : 'No data'
              }
              hint="Estimate"
            />
            <Stat
              label="Automation success"
              value={asPercent(metrics?.automation_success_rate)}
              hint="Last 7 days"
            />
          </StatGroup>
        </DataStatus>
      </section>
    </div>
  );
}
