import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { DATA_UNAVAILABLE, DataError } from '@/components/common/DataStatus';
import { useSystemMonitoring } from '@/hooks/useSystemMonitoring';
import { useAutomatedAlerts } from '@/hooks/useAutomatedAlerts';
import { useAuth } from '@/contexts/AuthContext';

const SEVERITY_VARIANT = {
  critical: 'destructive',
  high: 'destructive',
  medium: 'warning',
  low: 'secondary',
} as const;

type Service = { name: string; status: string; response_time?: number };

export function RealTimeDashboard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { systemStatus, isLoading } = useSystemMonitoring();
  const {
    activeAlerts,
    isLoading: alertsLoading,
    acknowledgeAlert,
    isAcknowledging,
  } = useAutomatedAlerts();
  const retry = (key: string) => void queryClient.refetchQueries({ queryKey: [key] });

  if (isLoading || alertsLoading) {
    return (
      <div className="space-y-6" role="status" aria-label="Loading system monitoring">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  const overall: string | undefined = systemStatus?.overall_status;
  const apiResponseTime = Number(systemStatus?.api?.avg_response_time || 0);
  const databaseConnections = Number(systemStatus?.database?.connections || 0);
  const databaseStatus: string | undefined = systemStatus?.database?.status;
  const services: Service[] = systemStatus?.services ?? [];
  const criticalCount = activeAlerts?.filter((a) => a.severity === 'critical').length ?? 0;
  // A missing value is shown as missing. It must never read as "healthy".
  const word = (value?: string) =>
    value ? <span className="inline-block first-letter:uppercase">{value}</span> : DATA_UNAVAILABLE;

  return (
    <div className="space-y-6">
      <section className="surface min-w-0">
        <h2 className="border-b px-4 py-3 text-base font-semibold">Active alerts</h2>
        {!activeAlerts ? (
          <div className="p-4">
            <DataError resource="active alerts" onRetry={() => retry('automated-alerts')} />
          </div>
        ) : activeAlerts.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No active alerts</p>
        ) : (
          <>
            <ul className="divide-y">
              {activeAlerts.slice(0, 10).map((alert) => (
                <li
                  key={alert.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
                >
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      <Badge variant={SEVERITY_VARIANT[alert.severity] ?? 'secondary'}>
                        <span className="first-letter:uppercase">{alert.severity}</span>
                      </Badge>
                      <span className="min-w-0 break-words">{alert.message}</span>
                    </p>
                    <time className="text-sm tabular-nums text-muted-foreground">
                      {format(new Date(alert.timestamp), 'd MMM yyyy, HH:mm:ss')}
                    </time>
                  </div>
                  {!alert.acknowledged && (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Acknowledge: ${alert.message}`}
                      onClick={() =>
                        acknowledgeAlert({ alertId: alert.id, userId: user?.id || '' })
                      }
                      disabled={isAcknowledging}
                    >
                      Acknowledge
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {activeAlerts.length > 10 && (
              <p className="border-t px-4 py-3 text-sm text-muted-foreground">
                Showing the newest 10 of {activeAlerts.length}
              </p>
            )}
          </>
        )}
      </section>

      {!systemStatus && (
        <DataError resource="the system status" onRetry={() => retry('system-status')} />
      )}
      <StatGroup>
        <Stat
          label="System status"
          value={word(overall)}
          tone={overall === 'critical' ? 'critical' : overall === 'warning' ? 'warning' : 'neutral'}
          hint={
            systemStatus?.uptime_percentage
              ? `${systemStatus.uptime_percentage}% uptime`
              : 'Uptime not reported'
          }
        />
        <Stat
          label="Active alerts"
          value={activeAlerts?.length ?? DATA_UNAVAILABLE}
          tone={criticalCount > 0 ? 'critical' : 'neutral'}
          hint={activeAlerts && `${criticalCount} critical`}
        />
        <Stat
          label="API response time"
          value={apiResponseTime > 0 ? `${apiResponseTime} ms` : DATA_UNAVAILABLE}
          hint={
            apiResponseTime > 0
              ? `${systemStatus?.api?.requests_per_minute || 0} requests per minute`
              : 'No live API sample yet'
          }
        />
        <Stat
          label="Database"
          value={word(databaseStatus)}
          hint={
            databaseConnections > 0
              ? `${databaseConnections} connections`
              : 'Live connection count unavailable'
          }
        />
      </StatGroup>

      {services.length > 0 && (
        <section className="surface min-w-0">
          <h2 className="border-b px-4 py-3 text-base font-semibold">Services</h2>
          <ul className="divide-y text-sm">
            {services.map((service) => (
              <li
                key={service.name}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5"
              >
                <span className="min-w-0 break-words font-medium first-letter:uppercase">
                  {service.name}
                </span>
                <span className="flex items-center gap-3 tabular-nums text-muted-foreground">
                  {service.response_time !== undefined && `${service.response_time} ms`}
                  <Badge variant={service.status === 'up' ? 'success' : 'destructive'}>
                    <span className="first-letter:uppercase">{service.status}</span>
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
