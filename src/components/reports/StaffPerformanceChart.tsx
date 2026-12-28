import { useStaffPerformanceMetrics } from '@/hooks/useStaffAnalytics';
import {
  axisProps,
  CHART_COLOR,
  ChartPanel,
  gridProps,
  legendProps,
  tooltipProps,
} from '@/components/reports/ChartPanel';

export function StaffPerformanceChart() {
  const { data: metrics, isLoading, isError, refetch } = useStaffPerformanceMetrics();
  const chartData =
    metrics?.slice(0, 10).map((m) => ({
      name: m.staff_name.replace('Dr. ', ''),
      consultations: m.consultations_completed,
      prescriptions: m.prescriptions_written,
    })) ?? [];

  return (
    <ChartPanel
      title="Staff performance"
      description="Consultations completed and prescriptions written this month"
      resource="staff performance"
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
      isEmpty={chartData.length === 0}
      empty="No performance data available"
      height={Math.max(200, chartData.length * 56 + 70)}
      table={{
        columns: ['Staff member', 'Consultations', 'Prescriptions'],
        rows: chartData.map((row) => [row.name, row.consultations, row.prescriptions]),
      }}
    >
      {(R) => (
        <R.BarChart data={chartData} layout="vertical" margin={{ right: 24 }}>
          <R.CartesianGrid {...gridProps} vertical horizontal={false} />
          <R.XAxis type="number" allowDecimals={false} {...axisProps} />
          <R.YAxis type="category" dataKey="name" width={110} {...axisProps} />
          <R.Tooltip {...tooltipProps} />
          <R.Legend {...legendProps} />
          <R.Bar
            dataKey="consultations"
            name="Consultations"
            fill={CHART_COLOR.consultations}
            maxBarSize={18}
            radius={[0, 4, 4, 0]}
          />
          <R.Bar
            dataKey="prescriptions"
            name="Prescriptions"
            fill={CHART_COLOR.prescriptions}
            maxBarSize={18}
            radius={[0, 4, 4, 0]}
          />
        </R.BarChart>
      )}
    </ChartPanel>
  );
}
