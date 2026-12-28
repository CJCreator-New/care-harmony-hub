import { Check } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useInventoryAutomation } from '@/hooks/useInventoryAutomation';

const VISIBLE_ALERTS = 10;

const ALERT_TYPE: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  out_of_stock: { label: 'Out of stock', variant: 'destructive' },
  expired: { label: 'Expired', variant: 'destructive' },
  low_stock: { label: 'Low stock', variant: 'warning' },
  expiring_soon: { label: 'Expiring soon', variant: 'warning' },
};

export const LowStockAlertCard = () => {
  const { activeAlerts, acknowledgeAlert, isLoading, alertsError, refetchAlerts } =
    useInventoryAutomation();

  return (
    <section aria-labelledby="stock-alerts-heading" className="surface">
      <h3 id="stock-alerts-heading" className="px-4 pt-4 text-sm font-semibold">
        Stock alerts
        {activeAlerts.length > 0 && ` (${activeAlerts.length})`}
      </h3>
      {alertsError ? (
        <DataError resource="stock alerts" onRetry={() => refetchAlerts()} className="m-4" />
      ) : isLoading ? (
        <div role="status" aria-label="Loading stock alerts" className="space-y-3 p-4">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-5 w-1/2" />
        </div>
      ) : activeAlerts.length === 0 ? (
        <p className="p-4 pt-1 text-sm text-muted-foreground">No open stock alerts</p>
      ) : (
        <>
          <ul className="divide-y">
            {activeAlerts.slice(0, VISIBLE_ALERTS).map((alert) => {
              const type = ALERT_TYPE[alert.alert_type] ?? {
                label: alert.alert_type.replace('_', ' '),
                variant: 'secondary',
              };
              return (
                <li
                  key={alert.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm"
                >
                  <div className="min-w-0 flex-1 basis-44">
                    <p className="break-words font-medium">
                      {alert.medication?.name ?? 'Medication not recorded'}
                    </p>
                    <p className="text-muted-foreground">
                      {alert.current_quantity} left, alert at {alert.threshold_quantity}
                    </p>
                  </div>
                  <Badge variant={type.variant}>{type.label}</Badge>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={acknowledgeAlert.isPending}
                    onClick={() => acknowledgeAlert.mutate(alert.id)}
                  >
                    <Check aria-hidden="true" />
                    Acknowledge
                    <span className="sr-only"> alert for {alert.medication?.name}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
          {activeAlerts.length > VISIBLE_ALERTS && (
            <p className="border-t px-4 py-3 text-sm text-muted-foreground">
              {VISIBLE_ALERTS} of {activeAlerts.length} shown
            </p>
          )}
        </>
      )}
    </section>
  );
};
