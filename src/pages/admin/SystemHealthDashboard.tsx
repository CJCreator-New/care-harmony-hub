/**
 * System Health Dashboard
 * Admin-only component for monitoring system status, service health, and metrics
 */

import { useEffect, useState } from 'react';
import { format, formatDistanceStrict } from 'date-fns';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { AIMetricsChart } from '@/components/admin/AIMetricsChart';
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
    lovable_ai?: 'healthy' | 'unhealthy' | 'untested';
    email_service?: 'healthy' | 'unhealthy' | 'untested';
  };
  metrics: {
    response_time_ms: number;
    memory_usage_mb: number;
  };
}

type ServiceStatus = 'healthy' | 'unhealthy' | 'untested';

const STATUS_VARIANT: Record<HealthCheckResponse['status'], BadgeProps['variant']> = {
  healthy: 'success',
  degraded: 'warning',
  unhealthy: 'destructive',
};

const SERVICE_BADGE: Record<ServiceStatus, { label: string; variant: BadgeProps['variant'] }> = {
  healthy: { label: 'Working', variant: 'success' },
  unhealthy: { label: 'Not working', variant: 'destructive' },
  untested: { label: 'Not set up', variant: 'outline' },
};

export function SystemHealthDashboard() {
  // FUNC-17: usePermissions() has no `hasPermission`; calling it crashed the page.
  const { can } = usePermissions();
  const [health, setHealth] = useState<HealthCheckResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const isAdmin = can('system-health');

  const fetchHealth = async () => {
    try {
      setLoading(true);
      // A relative fetch('/functions/v1/...') hits the SPA host, not Supabase (FUNC-17).
      const { data, error } = await supabase.functions.invoke<HealthCheckResponse>('health-check', {
        method: 'GET',
      });
      let body = data;
      if (error) {
        // health-check answers 503 with a full report when a service is down;
        // invoke() surfaces that as an error carrying the Response in `context`.
        const context = (error as { context?: unknown }).context;
        if (context instanceof Response) {
          body = (await context.json().catch(() => null)) as HealthCheckResponse | null;
        }
        if (!body) throw error;
      }
      // An empty report has no status to show. It is a failed check, not a healthy one.
      if (!body?.status || !body.services) throw new Error('The report was empty');
      setHealth(body);
      setFailed(false);
    } catch (error) {
      setFailed(true);
      const message = error instanceof Error ? error.message : 'Failed to fetch health status';
      toast.error(`Health check failed: ${message}`);
      console.error('Health check error:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
    // Auto-refresh every 30 seconds
    const interval = setInterval(fetchHealth, 30000);
    return () => clearInterval(interval);
  }, []);

  if (!isAdmin) {
    return (
      <Alert variant="destructive">
        <TriangleAlert aria-hidden="true" />
        <AlertDescription>
          Access denied. Admin role required to view system health.
        </AlertDescription>
      </Alert>
    );
  }

  const services: Array<[string, ServiceStatus | undefined]> = health
    ? [
        ['Database', health.services.database],
        ['Sign-in', health.services.auth],
        ['File storage', health.services.storage],
        ['Lovable AI', health.external_apis?.lovable_ai],
        ['Email', health.external_apis?.email_service],
      ]
    : [];
  const down = services.filter(([, status]) => status === 'unhealthy').map(([name]) => name);

  return (
    <div className="space-y-6">
      <PageHeader
        title="System health"
        description={health && `Checked at ${format(new Date(health.timestamp), 'HH:mm:ss')}`}
        descriptionPending={loading && !health}
        meta={
          health && (
            <Badge variant={STATUS_VARIANT[health.status]}>{health.status.toUpperCase()}</Badge>
          )
        }
        actions={
          <Button variant="outline" onClick={fetchHealth} loading={loading}>
            <RefreshCw aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      {failed && (
        <div className="space-y-2">
          <DataError resource="the system health report" onRetry={() => void fetchHealth()} />
          {health && (
            <p className="text-sm text-muted-foreground">
              The figures below are from the last check that worked.
            </p>
          )}
        </div>
      )}

      {loading && !health && !failed && (
        <div role="status" aria-label="Loading the system health report" className="space-y-6">
          <Skeleton className="h-60 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      )}

      {health && (
        <>
          {health.status !== 'healthy' && (
            <Alert variant="destructive">
              <TriangleAlert aria-hidden="true" />
              <AlertDescription>
                System status is {health.status}.
                {down.length > 0 && ` Not working: ${down.join(', ')}.`}
              </AlertDescription>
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

          <AIMetricsChart enabled={true} />
        </>
      )}
    </div>
  );
}

/** Route page: renders inside the app shell so navigation stays available (FUNC-17). */
export default function SystemHealthDashboardPage() {
  return (
    <DashboardLayout>
      <SystemHealthDashboard />
    </DashboardLayout>
  );
}
