import { useNavigate } from 'react-router-dom';

import { DataError, StatValue } from '@/components/common/DataStatus';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useInvoiceStats } from '@/hooks/useBilling';
import { useMoneyReport } from '@/hooks/useReports';
import { formatCurrency } from '@/lib/format';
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
import { ReportView, TablePanel } from './ReportView';

const ABOUT =
  'Bills by the day they were made, and payments by the day they were taken. Cancelled bills are left out.';
const BY_DAY = 'Billed and collected';

/** Short amounts for the axis, in the words used in India: lakh and crore. */
const axisMoney = (amount: number): string => {
  if (amount >= 1e7) return `₹${+(amount / 1e7).toFixed(1)} cr`;
  if (amount >= 1e5) return `₹${+(amount / 1e5).toFixed(1)} L`;
  return formatCurrency(amount, { fractionDigits: 0 });
};

/** Is what we bill also paid, how is it paid, and how much is still owed? */
export function MoneyReport({ period }: { period: Period }) {
  const navigate = useNavigate();
  const { data: money, isPending, isError, refetch } = useMoneyReport(period);
  const owed = useInvoiceStats();
  const isOneDay = daysIn(period) === 1;

  const before = (amount: number | undefined) =>
    amount === undefined
      ? `Nothing recorded in ${beforeLabel(period)}`
      : `${formatCurrency(amount)} in ${beforeLabel(period)}`;

  const totals: ReportTable = {
    title: 'Totals',
    columns: [{ label: 'Figure' }, { label: 'Amount', money: true }],
    rows: [
      ['Collected', isError ? undefined : money?.collected],
      ['Billed', isError ? undefined : money?.billed],
      ['Owed now, all bills', owed.isError ? undefined : owed.data?.totalOutstanding],
    ],
  };
  const byDay: ReportTable | undefined = money && {
    title: BY_DAY,
    columns: [
      { label: money.unit },
      { label: 'Billed', money: true },
      { label: 'Collected', money: true },
    ],
    rows: money.isEmpty
      ? []
      : money.buckets.map(({ label, billed, collected }) => [label, billed, collected]),
  };
  const methods: ReportTable | undefined = money && {
    title: 'How it was paid',
    note: 'To compare with the cash drawer, the UPI app and the card machine.',
    columns: [{ label: 'Method' }, { label: 'Payments' }, { label: 'Amount', money: true }],
    rows: money.methods.map(({ method, payments, amount }) => [method, payments, amount]),
  };
  const undated = money?.undated
    ? `${formatCurrency(money.undated)} of these bills is marked as paid without a payment record, so it is not in Collected.`
    : undefined;

  const isLoading = isPending || owed.isPending;
  const loaded = byDay && methods && !isError ? [byDay, methods] : [];

  return (
    <ReportView
      name="Money"
      about={ABOUT}
      period={period}
      tables={isLoading ? undefined : [{ ...totals, note: undated }, ...loaded]}
    >
      <div className="space-y-3">
        <StatGroup>
          <Stat
            label="Collected"
            value={
              <StatValue
                isLoading={isPending}
                isError={isError}
                value={formatCurrency(money?.collected)}
                resource="money collected"
              />
            }
            hint={money && !isError ? before(money.collectedBefore) : undefined}
          />
          <Stat
            label="Billed"
            value={
              <StatValue
                isLoading={isPending}
                isError={isError}
                value={formatCurrency(money?.billed)}
                resource="money billed"
              />
            }
            hint={money && !isError ? before(money.billedBefore) : undefined}
          />
          <Stat
            label="Owed now, all bills"
            value={
              <StatValue
                isLoading={owed.isPending}
                isError={owed.isError}
                value={formatCurrency(owed.data?.totalOutstanding)}
                resource="money owed"
              />
            }
            hint="Open billing"
            onClick={() => navigate('/billing')}
          />
        </StatGroup>
        {isError && <DataError resource="bills and payments" onRetry={() => void refetch()} />}
        {owed.isError && (
          <DataError resource="what is owed now" onRetry={() => void owed.refetch()} />
        )}
        {undated && !isError && <p className="text-sm text-muted-foreground">{undated}</p>}
      </div>

      {!isError && (
        <>
          {!isOneDay && (
            <ChartPanel
              title={BY_DAY}
              note="Collected stays below Billed when patients leave without paying, or claims are open."
              resource="bills and payments"
              table={byDay}
              isError={false}
              onRetry={() => void refetch()}
              empty="Nothing was billed or collected on these days."
            >
              {({ BarChart, Bar, CartesianGrid, Legend, Tooltip, XAxis, YAxis }) => (
                <BarChart data={money?.buckets} barGap={2} margin={{ top: 8, right: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="label" {...axisProps} minTickGap={16} />
                  <YAxis {...axisProps} width={64} tickFormatter={axisMoney} />
                  <Tooltip
                    {...tooltipProps}
                    formatter={(amount) => formatCurrency(Number(amount))}
                  />
                  <Legend {...legendProps} />
                  <Bar
                    dataKey="billed"
                    name="Billed"
                    fill={SERIES[0]}
                    radius={[4, 4, 0, 0]}
                    {...barProps}
                  />
                  <Bar
                    dataKey="collected"
                    name="Collected"
                    fill={SERIES[1]}
                    radius={[4, 4, 0, 0]}
                    {...barProps}
                  />
                </BarChart>
              )}
            </ChartPanel>
          )}
          {methods ? (
            <TablePanel table={methods} empty="No payments were recorded on these days." />
          ) : (
            <Skeleton role="status" aria-label="Loading how it was paid" className="h-48" />
          )}
        </>
      )}
    </ReportView>
  );
}
