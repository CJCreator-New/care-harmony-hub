import { DataError, StatValue } from '@/components/common/DataStatus';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useBookingReport, useCompletedVisits, useWaitReport } from '@/hooks/useReports';
import { formatNumber } from '@/lib/format';
import {
  axisProps,
  barProps,
  ChartPanel,
  gridProps,
  legendProps,
  SERIES,
  tooltipProps,
} from './ChartPanel';
import { beforeLabel, daysIn, type Period } from './period';
import type { ReportTable } from './reportTable';
import { ReportView } from './ReportView';

const ABOUT =
  'Completed visits include patients who came without a booking. Booked visits are counted on the day they were booked for.';

const OUTCOMES = [
  { key: 'seen', label: 'Seen' },
  { key: 'didNotCome', label: 'Did not come' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'open', label: 'Still open' },
] as const;

/** Enough hands at the right hour, and enough reminders before a visit? */
export function VisitsReport({ period }: { period: Period }) {
  const completed = useCompletedVisits(period);
  const bookings = useBookingReport(period);
  const waits = useWaitReport(period);
  const booked = bookings.isError ? undefined : bookings.data;
  const wait = waits.isError ? undefined : waits.data;

  const withoutStart = wait?.withoutStart
    ? `${formatNumber(wait.withoutStart)} of ${formatNumber(wait.arrivals)} arrivals have no start time and are left out`
    : undefined;

  const bookingTable: ReportTable | undefined = booked && {
    title: 'What became of booked visits',
    columns: [{ label: booked.unit }, ...OUTCOMES.map(({ label }) => ({ label }))],
    rows: booked.booked
      ? booked.buckets.map((bucket) => [bucket.label, ...OUTCOMES.map(({ key }) => bucket[key])])
      : [],
  };
  const waitTable: ReportTable | undefined = wait && {
    title: 'Wait by hour of arrival',
    note: withoutStart && `${withoutStart}.`,
    columns: [
      { label: 'Arrived from' },
      { label: 'Arrivals' },
      { label: 'Median wait', unit: 'min' },
    ],
    rows: wait.hours.map(({ label, arrivals, median }) => [label, arrivals, median ?? null]),
  };
  const totals: ReportTable = {
    title: 'Totals',
    columns: [{ label: 'Figure' }, { label: 'Number' }],
    rows: [
      ['Visits completed', completed.isError ? undefined : completed.data?.now],
      ['Visits booked', booked?.booked],
      ['Did not come', booked?.didNotCome],
      ['Median wait in minutes', wait && (wait.median ?? null)],
    ],
  };
  const isLoading = completed.isPending || bookings.isPending || waits.isPending;
  const tables = [totals, bookingTable, waitTable].filter((table) => table !== undefined);

  const completedHint = () => {
    if (!completed.data || completed.isError) return undefined;
    const { before } = completed.data;
    return before
      ? `${formatNumber(before)} in ${beforeLabel(period)}`
      : `None recorded in ${beforeLabel(period)}`;
  };

  return (
    <ReportView name="Visits" about={ABOUT} period={period} tables={isLoading ? undefined : tables}>
      <div className="space-y-3">
        <StatGroup>
          <Stat
            label="Visits completed"
            value={
              <StatValue
                isLoading={completed.isPending}
                isError={completed.isError}
                value={formatNumber(completed.data?.now)}
                resource="completed visits"
              />
            }
            hint={completedHint()}
          />
          <Stat
            label="Visits booked"
            value={
              <StatValue
                isLoading={bookings.isPending}
                isError={bookings.isError}
                value={formatNumber(booked?.booked)}
                resource="booked visits"
              />
            }
          />
          <Stat
            label="Did not come"
            value={
              <StatValue
                isLoading={bookings.isPending}
                isError={bookings.isError}
                value={formatNumber(booked?.didNotCome)}
                resource="missed visits"
              />
            }
            hint={booked?.booked ? `of ${formatNumber(booked.booked)} booked` : undefined}
          />
          <Stat
            label="Median wait"
            value={
              <StatValue
                isLoading={waits.isPending}
                isError={waits.isError}
                value={
                  wait?.median === undefined ? 'Not recorded' : `${formatNumber(wait.median)} min`
                }
                resource="the median wait"
              />
            }
            hint="From check-in to the start of the visit"
          />
        </StatGroup>
        {completed.isError && (
          <DataError resource="completed visits" onRetry={() => void completed.refetch()} />
        )}
      </div>

      <ChartPanel
        title="What became of booked visits"
        note="If many people miss one day of the week, ring them the day before."
        resource="booked visits"
        table={bookingTable}
        isError={bookings.isError}
        onRetry={() => void bookings.refetch()}
        empty="No visits were booked for these days."
        isOneDay={daysIn(period) === 1}
      >
        {({ BarChart, Bar, CartesianGrid, Legend, Tooltip, XAxis, YAxis }) => (
          <BarChart data={booked?.buckets} margin={{ top: 8, right: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" {...axisProps} minTickGap={16} />
            <YAxis {...axisProps} width={40} allowDecimals={false} />
            <Tooltip {...tooltipProps} />
            <Legend {...legendProps} />
            {OUTCOMES.map(({ key, label }, index) => (
              <Bar
                key={key}
                dataKey={key}
                name={label}
                stackId="visits"
                fill={SERIES[index]}
                stroke="hsl(var(--card))"
                strokeWidth={2}
                {...barProps}
              />
            ))}
          </BarChart>
        )}
      </ChartPanel>

      <ChartPanel
        title="Wait by hour of arrival"
        note={`The middle wait in minutes: long hours need more staff, or fewer bookings.${withoutStart ? ` ${withoutStart}.` : ''}`}
        resource="waiting times"
        table={waitTable}
        isError={waits.isError}
        onRetry={() => void waits.refetch()}
        empty="Nobody was checked in on these days."
      >
        {({ BarChart, Bar, CartesianGrid, Tooltip, XAxis, YAxis }) => (
          <BarChart data={wait?.hours} margin={{ top: 8, right: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="label" {...axisProps} minTickGap={16} />
            <YAxis {...axisProps} width={56} allowDecimals={false} unit=" min" />
            <Tooltip {...tooltipProps} formatter={(minutes) => `${minutes} min`} />
            <Bar
              dataKey="median"
              name="Median wait"
              fill={SERIES[0]}
              radius={[4, 4, 0, 0]}
              {...barProps}
            />
          </BarChart>
        )}
      </ChartPanel>
    </ReportView>
  );
}
