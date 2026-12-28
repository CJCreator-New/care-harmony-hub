import { DataError, StatValue } from '@/components/common/DataStatus';
import { formatWait } from '@/components/queue/waitTime';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useReceptionistStats } from '@/hooks/useReceptionistStats';
import { formatCurrency } from '@/lib/format';

/** Today's desk figures. Trends are left out until they come from hospital records. */
export function ReceptionistAnalytics() {
  const { data: stats, isError, refetch } = useReceptionistStats();

  const figures = [
    { label: 'Patients served', value: stats?.completedToday },
    {
      label: 'Average wait',
      value: stats?.avgWaitTime == null ? 'Not known yet' : formatWait(stats.avgWaitTime),
    },
    {
      label: 'Revenue collected',
      value: formatCurrency(stats?.totalRevenue, { fractionDigits: 0 }),
    },
    { label: 'Pending invoices', value: stats?.pendingInvoices },
  ];

  return (
    <section aria-labelledby="desk-analytics" className="space-y-3">
      <h2 id="desk-analytics" className="text-base font-semibold">
        Today at the desk
      </h2>
      {isError && <DataError resource="today's figures" onRetry={() => void refetch()} />}
      <StatGroup>
        {figures.map(({ label, value }) => (
          <Stat
            key={label}
            label={label}
            value={
              <StatValue
                resource={label}
                isLoading={!stats && !isError}
                isError={isError}
                value={value}
              />
            }
          />
        ))}
      </StatGroup>
      <p className="text-sm text-muted-foreground">
        Trends by day, hour and appointment type are not available yet.
      </p>
    </section>
  );
}
