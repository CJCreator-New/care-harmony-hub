import { useAppointmentTypeBreakdown } from '@/hooks/useStaffAnalytics';
import {
  axisProps,
  CHART_COLOR,
  ChartPanel,
  gridProps,
  tooltipProps,
} from '@/components/reports/ChartPanel';

/** Sorted bars, not a pie: a hospital has more appointment types than a pie can show. */
export function AppointmentTypePieChart() {
  const { data, isLoading, isError, refetch } = useAppointmentTypeBreakdown();
  const breakdown = [...(data ?? [])].sort((a, b) => b.value - a.value);
  const total = breakdown.reduce((sum, type) => sum + type.value, 0);

  return (
    <ChartPanel
      title="Appointment types"
      description="Appointments this month, most common first"
      resource="appointment types"
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      isEmpty={breakdown.length === 0}
      empty="No appointments this month"
      height={Math.max(160, breakdown.length * 44 + 40)}
      table={{
        columns: ['Type', 'Appointments', 'Share'],
        rows: breakdown.map((type) => [
          type.name,
          type.value,
          `${((type.value / total) * 100).toFixed(0)}%`,
        ]),
      }}
    >
      {(R) => (
        <R.BarChart data={breakdown} layout="vertical" margin={{ right: 24 }}>
          <R.CartesianGrid {...gridProps} vertical horizontal={false} />
          <R.XAxis type="number" allowDecimals={false} {...axisProps} />
          <R.YAxis type="category" dataKey="name" width={110} {...axisProps} />
          <R.Tooltip {...tooltipProps} />
          <R.Bar
            dataKey="value"
            name="Appointments"
            fill={CHART_COLOR.appointments}
            maxBarSize={24}
            radius={[0, 4, 4, 0]}
          />
        </R.BarChart>
      )}
    </ChartPanel>
  );
}
