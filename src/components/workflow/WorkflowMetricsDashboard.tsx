import type { ReactNode } from 'react';
import { useWorkflowMetrics, useWorkflowStages } from '@/hooks/useWorkflowMetrics';
import { useBottleneckDetection } from '@/hooks/useBottleneckDetection';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { AlertTriangle } from 'lucide-react';

const STAGE_STATUS = {
  good: { label: 'Within target', variant: 'success' },
  warning: { label: 'Above target', variant: 'warning' },
  critical: { label: 'Far above target', variant: 'destructive' },
} as const;

const averageTime = (value: number, timedRecords: number) =>
  timedRecords === 0 ? 'No times recorded' : `${value.toFixed(1)} min`;

const sentence = (text: string) => {
  const words = text.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function WorkflowMetricsDashboard() {
  const { data: metrics, isLoading, isError, refetch } = useWorkflowMetrics();
  const stages = useWorkflowStages();
  const {
    data: bottlenecks,
    isError: bottlenecksError,
    refetch: refetchBottlenecks,
  } = useBottleneckDetection();

  const figure = (value: ReactNode) => (
    <StatValue isLoading={isLoading} isError={isError} value={value} resource="workflow times" />
  );

  return (
    <div className="space-y-6">
      {bottlenecksError && (
        <DataError resource="bottlenecks" onRetry={() => void refetchBottlenecks()} />
      )}
      {bottlenecks?.map((bottleneck) => (
        <Alert
          key={`${bottleneck.stage_name}-${bottleneck.severity}`}
          variant={bottleneck.severity === 'critical' ? 'destructive' : 'warning'}
        >
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>
            {sentence(bottleneck.stage_name)}: {bottleneck.severity} bottleneck
          </AlertTitle>
          <AlertDescription>
            <p>{bottleneck.recommendation}</p>
            <p className="tabular-nums">
              Average wait {bottleneck.avg_wait_time.toFixed(1)} min, {bottleneck.queue_length} in
              queue
            </p>
          </AlertDescription>
        </Alert>
      ))}

      {isError && <DataError resource="workflow times" onRetry={() => void refetch()} />}

      <StatGroup className="grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Check-in to nurse"
          value={figure(
            metrics && averageTime(metrics.checkInToNurse, metrics.timedRecords.checkInToNurse)
          )}
          hint="Target: under 10 min"
        />
        <Stat
          label="Lab turnaround"
          value={figure(
            metrics && averageTime(metrics.labTurnaround, metrics.timedRecords.labTurnaround)
          )}
          hint="Target: under 60 min"
        />
        <Stat
          label="Patients per day"
          value={figure(metrics?.patientThroughput.toFixed(1))}
          hint="Target: 8 or more"
        />
        <Stat
          label="No-show rate"
          value={figure(metrics && `${metrics.noShowRate.toFixed(1)}%`)}
          hint="Target: under 10%"
        />
      </StatGroup>

      {!isError && (
        <section className="surface min-w-0">
          <h2 className="border-b px-4 py-3 text-base font-semibold">Time at each stage</h2>
          {isLoading ? (
            <div className="space-y-3 p-4" role="status" aria-label="Loading workflow times">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-full" />
            </div>
          ) : !metrics ? (
            <p className="p-4 text-sm text-muted-foreground">No workflow times yet</p>
          ) : (
            <ul className="divide-y text-sm">
              {stages.map((stage) => (
                <li
                  key={stage.stage}
                  className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2.5"
                >
                  <span className="min-w-0 break-words font-medium">{sentence(stage.stage)}</span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums text-muted-foreground">
                    <span>
                      {averageTime(stage.avgTime, stage.timedRecords)}, target {stage.target} min
                    </span>
                    {stage.timedRecords > 0 && (
                      <Badge variant={STAGE_STATUS[stage.status].variant}>
                        {STAGE_STATUS[stage.status].label}
                      </Badge>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
