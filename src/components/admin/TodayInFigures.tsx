import type { ReactNode } from 'react';

import { DataError, StatValue } from '@/components/common/DataStatus';
import { formatWait } from '@/components/queue/waitTime';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useAdminStats } from '@/hooks/useAdminStats';
import { formatCurrency } from '@/lib/format';

/** The day so far. Plain figures: a quiet morning is not a warning. */
export function TodayInFigures() {
  const { data: today, isLoading, isError, refetch } = useAdminStats();

  // When the read fails, every figure shows a dash rather than 0.
  const figure = (value: ReactNode) => (
    <StatValue
      isLoading={isLoading}
      isError={isError}
      value={value ?? 0}
      resource="today's figures"
    />
  );
  const hint = (text: ReactNode) => (today && !isError ? text : undefined);

  return (
    <section aria-labelledby="today" className="space-y-3">
      <h2 id="today" className="text-base font-semibold">
        Today so far
      </h2>
      {isError && <DataError resource="today's figures" onRetry={() => void refetch()} />}

      <StatGroup className="grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Appointments"
          value={figure(today?.appointments)}
          hint={hint(`${today?.completed} completed, ${today?.cancelled} cancelled`)}
        />
        <Stat
          label="Patients checked in"
          value={figure(today?.checkedIn)}
          hint={hint(`${today?.inService} with a doctor now`)}
        />
        <Stat
          label="Average wait to be seen"
          value={figure(
            today && today.averageWait === null ? 'None yet' : formatWait(today?.averageWait ?? 0)
          )}
        />
        <Stat
          label="Money received"
          value={figure(formatCurrency(today?.collected ?? 0, { fractionDigits: 0 }))}
          hint={hint(
            `${today?.unpaidBills} ${today?.unpaidBills === 1 ? 'bill is' : 'bills are'} unpaid, all days`
          )}
        />
      </StatGroup>

      {!isError && !!today?.departments.length && (
        <div className="surface min-w-0">
          <h3 className="border-b px-4 py-3 text-sm font-semibold">By department</h3>
          <ul className="divide-y text-sm">
            {today.departments.map(({ name, patients, completed, averageWait }) => (
              <li
                key={name}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2.5"
              >
                <span className="min-w-0 break-words font-medium">{name}</span>
                <span className="tabular-nums text-muted-foreground">
                  {patients} {patients === 1 ? 'patient' : 'patients'}, {completed} completed
                  {averageWait !== null && `, average wait ${formatWait(averageWait)}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
