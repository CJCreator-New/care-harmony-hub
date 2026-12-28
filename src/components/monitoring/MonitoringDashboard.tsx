import { useState } from 'react';
import { CircleCheck, RefreshCw, TriangleAlert } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { format, subDays, subHours } from 'date-fns';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

type TimeRange = '1h' | '24h' | '7d';

const TIME_RANGES: Record<TimeRange, string> = {
  '1h': 'Last hour',
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
};

const REFRESH_INTERVAL_MS = 30000;

const LEVELS: Record<string, { label: string; variant: 'destructive' | 'warning' | 'outline' }> = {
  critical: { label: 'Critical', variant: 'destructive' },
  warning: { label: 'Warning', variant: 'warning' },
  info: { label: 'Information', variant: 'outline' },
};

interface SystemMetrics {
  uptime: number;
  responseTime: number;
  errorRate: number;
  activeUsers: number;
  databaseConnections: number;
  memoryUsage: number;
  cpuUsage: number;
}

interface ErrorSummary {
  total: number;
  critical: number;
  warning: number;
  info: number;
  recentErrors: Array<{
    id: string;
    message: string;
    level: 'critical' | 'warning' | 'info';
    timestamp: string;
    userId?: string;
  }>;
}

interface PerformanceMetrics {
  averageResponseTime: number;
  slowestEndpoints: Array<{
    endpoint: string;
    averageTime: number;
    callCount: number;
  }>;
  databaseQueryPerformance: Array<{
    query: string;
    averageTime: number;
    callCount: number;
  }>;
}

export default function MonitoringDashboard() {
  const { hospital } = useAuth();
  const [timeRange, setTimeRange] = useState<TimeRange>('1h');

  // System metrics query
  const { data: systemMetrics, refetch: refetchMetrics } = useQuery({
    queryKey: ['system-metrics', hospital?.id, timeRange],
    queryFn: async (): Promise<SystemMetrics> => {
      if (!hospital?.id) return {} as SystemMetrics;

      // Mock data - in production, this would come from monitoring service
      return {
        uptime: 99.9,
        responseTime: 245,
        errorRate: 0.02,
        activeUsers: 47,
        databaseConnections: 12,
        memoryUsage: 68,
        cpuUsage: 34,
      };
    },
    enabled: !!hospital?.id,
    refetchInterval: REFRESH_INTERVAL_MS,
  });

  // Error summary query
  const {
    data: errorSummary,
    isError: errorsFailed,
    isFetching: errorsFetching,
    refetch: refetchErrors,
  } = useQuery({
    queryKey: ['error-summary', hospital?.id, timeRange],
    queryFn: async (): Promise<ErrorSummary> => {
      if (!hospital?.id) return {} as ErrorSummary;

      // Get recent errors from activity logs
      const timeFilter =
        timeRange === '1h'
          ? subHours(new Date(), 1)
          : timeRange === '24h'
            ? subDays(new Date(), 1)
            : subDays(new Date(), 7);

      const { data: errors, error } = await supabase
        .from('activity_logs')
        .select('*')
        .eq('hospital_id', hospital.id)
        .eq('action_type', 'error')
        .gte('created_at', timeFilter.toISOString())
        .order('created_at', { ascending: false })
        .limit(10);

      // Thrown, so that a failure is not shown as "no errors".
      if (error) throw error;

      return {
        total: errors?.length || 0,
        critical:
          errors?.filter((e) => {
            const details = e.details as any;
            return details?.severity === 'critical';
          }).length || 0,
        warning:
          errors?.filter((e) => {
            const details = e.details as any;
            return details?.severity === 'warning';
          }).length || 0,
        info:
          errors?.filter((e) => {
            const details = e.details as any;
            return details?.severity === 'info';
          }).length || 0,
        recentErrors:
          errors?.map((e) => {
            const details = e.details as any;
            return {
              id: e.id,
              message: details?.message || 'Unknown error',
              level: details?.severity || 'info',
              timestamp: e.created_at,
              userId: e.user_id,
            };
          }) || [],
      };
    },
    enabled: !!hospital?.id,
    refetchInterval: REFRESH_INTERVAL_MS,
  });

  // Performance metrics query
  const { data: performanceMetrics } = useQuery({
    queryKey: ['performance-metrics', hospital?.id, timeRange],
    queryFn: async (): Promise<PerformanceMetrics> => {
      if (!hospital?.id) return {} as PerformanceMetrics;

      // Mock performance data - in production, integrate with APM
      return {
        averageResponseTime: 245,
        slowestEndpoints: [
          { endpoint: '/api/patients/search', averageTime: 1200, callCount: 45 },
          { endpoint: '/api/appointments', averageTime: 890, callCount: 123 },
          { endpoint: '/api/reports/generate', averageTime: 2100, callCount: 12 },
        ],
        databaseQueryPerformance: [
          { query: 'SELECT patients WHERE hospital_id = ?', averageTime: 45, callCount: 234 },
          { query: 'SELECT appointments WITH patient JOIN', averageTime: 78, callCount: 156 },
          { query: 'INSERT consultation_notes', averageTime: 23, callCount: 89 },
        ],
      };
    },
    enabled: !!hospital?.id,
    refetchInterval: REFRESH_INTERVAL_MS,
  });

  const handleRefresh = () => {
    refetchMetrics();
    refetchErrors();
  };

  const count = (value: number | undefined) => (
    <StatValue
      isLoading={!errorSummary && !errorsFailed}
      isError={errorsFailed}
      value={value}
      resource="the error count"
    />
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="System monitoring"
        description={hospital?.name}
        actions={
          <>
            <div className="flex items-center gap-2">
              <Label htmlFor="monitoring-range">Period</Label>
              <Select value={timeRange} onValueChange={(value) => setTimeRange(value as TimeRange)}>
                <SelectTrigger id="monitoring-range" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TIME_RANGES).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" onClick={handleRefresh} loading={errorsFetching}>
              <RefreshCw aria-hidden="true" />
              Refresh
            </Button>
          </>
        }
      />

      <section aria-labelledby="monitoring-errors" className="space-y-3">
        <div>
          <h2 id="monitoring-errors" className="text-base font-semibold">
            Errors and events
          </h2>
          <p className="text-sm text-muted-foreground">
            {TIME_RANGES[timeRange]}, the latest 10 at most
          </p>
        </div>

        <StatGroup className="grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Critical"
            value={count(errorSummary?.critical)}
            tone={errorSummary?.critical ? 'critical' : 'neutral'}
          />
          <Stat
            label="Warnings"
            value={count(errorSummary?.warning)}
            tone={errorSummary?.warning ? 'warning' : 'neutral'}
          />
          <Stat label="Information" value={count(errorSummary?.info)} />
          <Stat label="All events" value={count(errorSummary?.total)} />
        </StatGroup>

        {errorsFailed ? (
          <DataError resource="the errors and events" onRetry={() => void refetchErrors()} />
        ) : !errorSummary ? (
          <div
            role="status"
            aria-label="Loading the errors and events"
            className="surface space-y-3 p-4"
          >
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : !errorSummary.recentErrors?.length ? (
          <EmptyState
            icon={CircleCheck}
            size="sm"
            className="surface"
            title="No errors reported in this period"
          />
        ) : (
          <ul className="surface divide-y">
            {errorSummary.recentErrors.map((error) => {
              const level = LEVELS[error.level] ?? {
                label: String(error.level),
                variant: 'outline' as const,
              };
              return (
                <li key={error.id} className="space-y-1 px-4 py-3 text-sm">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Badge variant={level.variant}>{level.label}</Badge>
                    <time className="tabular-nums text-muted-foreground">
                      {format(new Date(error.timestamp), 'd MMM yyyy, HH:mm:ss')}
                    </time>
                  </p>
                  <p className="break-words font-medium">{error.message}</p>
                  {error.userId && (
                    <p className="break-all text-muted-foreground">
                      User <span className="identifier">{error.userId}</span>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="monitoring-example" className="space-y-3">
        <h2
          id="monitoring-example"
          className="flex flex-wrap items-center gap-2 text-base font-semibold"
        >
          Performance and resources
          <Badge variant="warning">Example</Badge>
        </h2>
        <Alert variant="warning" role="note">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>
            No monitoring service is connected. The figures in this section are samples and say
            nothing about this system.
          </AlertDescription>
        </Alert>
        <StatGroup className="grid-cols-2 lg:grid-cols-4">
          <Stat label="Uptime" value={`${systemMetrics?.uptime ?? 0}%`} hint="Target: 99.9%" />
          <Stat
            label="Average response time"
            value={`${systemMetrics?.responseTime ?? 0} ms`}
            hint="Target: under 500 ms"
          />
          <Stat
            label="Error rate"
            value={`${(systemMetrics?.errorRate ?? 0).toFixed(2)}%`}
            hint="Target: under 0.1%"
          />
          <Stat label="Active users" value={systemMetrics?.activeUsers ?? 0} />
          <Stat label="Memory in use" value={`${systemMetrics?.memoryUsage ?? 0}%`} />
          <Stat label="CPU in use" value={`${systemMetrics?.cpuUsage ?? 0}%`} />
          <Stat
            label="Database connections"
            value={systemMetrics?.databaseConnections ?? 0}
            className="col-span-2"
          />
        </StatGroup>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <TimingList
            title="Slowest API addresses"
            rows={(performanceMetrics?.slowestEndpoints ?? []).map((row) => ({
              name: row.endpoint,
              count: `${row.callCount} calls`,
              averageTime: row.averageTime,
            }))}
          />
          <TimingList
            title="Slowest database queries"
            rows={(performanceMetrics?.databaseQueryPerformance ?? []).map((row) => ({
              name: row.query,
              count: `${row.callCount} runs`,
              averageTime: row.averageTime,
            }))}
          />
        </div>
      </section>
    </div>
  );
}

interface TimingListProps {
  title: string;
  rows: { name: string; count: string; averageTime: number }[];
}

function TimingList({ title, rows }: TimingListProps) {
  return (
    <section className="surface min-w-0">
      <h3 className="border-b px-4 py-3 text-sm font-semibold">{title}</h3>
      <ul className="divide-y text-sm">
        {rows.map((row) => (
          <li key={row.name} className="flex items-start justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
              <p className="font-mono [overflow-wrap:anywhere]">{row.name}</p>
              <p className="tabular-nums text-muted-foreground">{row.count}</p>
            </div>
            <p className="shrink-0 tabular-nums">{row.averageTime} ms</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
