import { useMonthlyTrends } from '@/hooks/useReports';
import {
  axisProps,
  CHART_COLOR,
  ChartPanel,
  gridProps,
  legendProps,
  tooltipProps,
} from '@/components/reports/ChartPanel';

const SERIES = [
  { key: 'appointments', name: 'Appointments' },
  { key: 'consultations', name: 'Consultations' },
  { key: 'patients', name: 'Unique patients' },
] as const;

export function MonthlyTrendsChart() {
  const { data: trends, isLoading, isError, refetch } = useMonthlyTrends();

  return (
    <ChartPanel
      title="Monthly trends"
      description="Last 6 months"
      resource="monthly trends"
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      isEmpty={!trends || trends.length === 0}
      empty="No trend data available"
      table={{
        columns: ['Month', ...SERIES.map((series) => series.name)],
        rows: (trends ?? []).map((row) => [
          row.month,
          row.appointments,
          row.consultations,
          row.patients,
        ]),
      }}
    >
      {(R) => (
        <R.LineChart data={trends} margin={{ right: 16 }}>
          <R.CartesianGrid {...gridProps} />
          <R.XAxis dataKey="month" {...axisProps} />
          <R.YAxis allowDecimals={false} width={40} {...axisProps} />
          <R.Tooltip {...tooltipProps} />
          <R.Legend {...legendProps} />
          {SERIES.map((series) => (
            <R.Line
              key={series.key}
              type="linear"
              dataKey={series.key}
              name={series.name}
              stroke={CHART_COLOR[series.key]}
              strokeWidth={2}
              dot={{ fill: CHART_COLOR[series.key], r: 3 }}
            />
          ))}
        </R.LineChart>
      )}
    </ChartPanel>
  );
}
