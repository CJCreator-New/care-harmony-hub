import { useQuery } from '@tanstack/react-query';
import { format, formatDistanceStrict } from 'date-fns';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { DATA_UNAVAILABLE, DataError } from '@/components/common/DataStatus';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { usePermissions } from '@/hooks/usePermissions';
import { supabase } from '@/integrations/supabase/client';

interface HealthCheckResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  services: {
    database: 'healthy' | 'unhealthy';
    auth: 'healthy' | 'unhealthy';
    storage: 'healthy' | 'unhealthy';
  };
  external_apis?: {
    email_service?: 'healthy' | 'unhealthy' | 'untested';
  };
  metrics: {
    response_time_ms: number;
    memory_usage_mb: number;
  };
}

type ServiceStatus = 'healthy' | 'unhealthy' | 'untested';

const STATUS_BADGE: Record<
  HealthCheckResponse['status'],
  { label: string; variant: BadgeProps['variant'] }
> = {
  healthy: { label: 'Working', variant: 'success' },
  degraded: { label: 'Partly working', variant: 'warning' },
  unhealthy: { label: 'Not working', variant: 'destructive' },
};

const SERVICE_BADGE: Record<ServiceStatus, { label: string; variant: BadgeProps['variant'] }> = {
  healthy: { label: 'Working', variant: 'success' },
  unhealthy: { label: 'Not working', variant: 'destructive' },
  untested: { label: 'Not set up', variant: 'outline' },
};

async function readHealth(): Promise<HealthCheckResponse> {
  const { data, error } = await supabase.functions.invoke<HealthCheckResponse>('health-check', {
    method: 'GET',
  });
  let report = data;
  if (error) {
    // health-check answers 503 with a full report when all services are down. `invoke` gives that
    // as an error with the response in `context`.
    const { context } = error as { context?: unknown };
    report = context instanceof Response ? await context.json().catch(() => null) : null;
    if (!report) throw error;
  }
  // An empty report has no status to show. It is a failed check, not a healthy one.
  if (!report?.status || !report.services) throw new Error('The report was empty');
  return report;
}

/** Whether the services behind the app answer. It shows only what `health-check` reports. */
export function SystemHealthDashboard() {
  const { can } = usePermissions();
  const mayRead = can('system-health');
  const {
    data: health,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['system-health'],
    queryFn: readHealth,
    enabled: mayRead,
    refetchInterval: 30_000,
    retry: false,
  });

  if (!mayRead) return <p>You do not have permission to view system health.</p>;

  const services: Array<[string, ServiceStatus | undefined]> = health
    ? [
        ['Database', health.services.database],
        ['Sign-in', health.services.auth],
        ['File storage', health.services.storage],
        ['Email', health.external_apis?.email_service],
      ]
    : [];
  const down = services.filter(([, status]) => status === 'unhealthy').map(([name]) => name);

  return (
    <div className="space-y-6">
      <PageHeader
        title="System health"
        description={health && `Checked at ${format(new Date(health.timestamp), 'HH:mm:ss')}`}
        descriptionPending={isLoading}
        meta={
          health && (
            <Badge variant={STATUS_BADGE[health.status]?.variant ?? 'outline'}>
              {STATUS_BADGE[health.status]?.label ?? health.status}
            </Badge>
          )
        }
        actions={
          <Button variant="outline" onClick={() => void refetch()} loading={isFetching}>
            <RefreshCw aria-hidden="true" />
            Check again
          </Button>
        }
      />

      {isError && (
        <div className="space-y-2">
          <DataError resource="the system health report" onRetry={() => void refetch()} />
          {health && (
            <p className="text-sm text-muted-foreground">
              The figures below are from the last check that worked.
            </p>
          )}
        </div>
      )}

      {isLoading && (
        <div role="status" aria-label="Loading the system health report" className="space-y-6">
          <Skeleton className="h-60 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      )}

      {health && (
        <>
          {down.length > 0 && (
            <Alert variant="destructive">
              <TriangleAlert aria-hidden="true" />
              <AlertDescription>Not working: {down.join(', ')}.</AlertDescription>
            </Alert>
          )}

          <section className="surface">
            <h2 className="border-b px-4 py-3 text-base font-semibold">Services</h2>
            <ul className="divide-y text-sm">
              {services.map(
                ([name, status]) =>
                  status && (
                    <li key={name} className="flex items-center justify-between gap-4 px-4 py-3">
                      <span className="font-medium">{name}</span>
                      <Badge variant={SERVICE_BADGE[status]?.variant ?? 'outline'}>
                        {SERVICE_BADGE[status]?.label ?? status}
                      </Badge>
                    </li>
                  )
              )}
            </ul>
          </section>

          <StatGroup className="grid-cols-1 sm:grid-cols-3">
            <Stat
              label="Response time"
              value={health.metrics ? `${health.metrics.response_time_ms} ms` : DATA_UNAVAILABLE}
            />
            <Stat
              label="Memory in use"
              value={health.metrics ? `${health.metrics.memory_usage_mb} MB` : DATA_UNAVAILABLE}
            />
            <Stat
              label="Running for"
              value={
                Number.isFinite(health.uptime)
                  ? formatDistanceStrict(0, health.uptime)
                  : DATA_UNAVAILABLE
              }
              hint="Since the health check last restarted"
            />
          </StatGroup>
        </>
      )}
    </div>
  );
}

export default function SystemHealthDashboardPage() {
  return (
    <DashboardLayout>
      <SystemHealthDashboard />
    </DashboardLayout>
  );
}
