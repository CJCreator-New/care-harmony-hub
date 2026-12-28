/**
 * AIMetricsChart - AI usage and cost for today, in the System Health Dashboard (Tier 3.2)
 */

import { useMemo } from 'react';
import { format } from 'date-fns';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { useAIMetrics } from '@/hooks/useAIMetrics';
import { StatValue } from '@/components/common/DataStatus';
import {
  axisProps,
  CHART_COLOR,
  ChartPanel,
  gridProps,
  tooltipProps,
} from '@/components/reports/ChartPanel';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Stat, StatGroup } from '@/components/ui/stat-group';

interface AIMetricsChartProps {
  hospitalId?: string;
  enabled?: boolean;
}

/** The cost is an estimate in dollars, as the AI service bills it. It is not in rupees. */
const dollars = (value: number, digits = 2) => `$${value.toFixed(digits)}`;

/** Calls, tokens and cost have different units, so each has its own chart and axis. */
const CHARTS = [
  { key: 'calls', title: 'Calls', color: CHART_COLOR.consultations, text: String },
  {
    key: 'tokens',
    title: 'Tokens',
    color: CHART_COLOR.prescriptions,
    text: (value: number) => value.toLocaleString('en-IN'),
  },
  {
    key: 'cost',
    title: 'Estimated cost',
    color: CHART_COLOR.revenue,
    text: (value: number) => dollars(value),
  },
] as const;

export function AIMetricsChart({ enabled = true }: AIMetricsChartProps) {
  const { metrics, stats, isLoading, error, refetch } = useAIMetrics(enabled);

  const chartData = useMemo(
    () =>
      metrics
        .map((m) => ({
          time: format(new Date(m.measured_at), 'HH:mm'),
          calls: m.ai_calls_count ?? 0,
          tokens: m.ai_tokens_used ?? 0,
          cost: m.ai_cost_estimate ?? 0,
        }))
        .reverse(), // Oldest first
    [metrics]
  );

  if (!enabled) return null;

  const failed = Boolean(error);
  const figure = (value: string | number) => (
    <StatValue
      isLoading={isLoading && !stats}
      isError={failed}
      value={value}
      resource="the AI usage"
    />
  );
  const calls = stats?.total_calls_today ?? 0;
  const tokens = stats?.total_tokens_today ?? 0;
  const cost = stats?.total_cost_today ?? 0;
  const known = !!stats && !failed;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">AI usage today</h2>
        <Button variant="outline" size="sm" onClick={() => void refetch()} loading={isLoading}>
          <RefreshCw aria-hidden="true" />
          Refresh AI usage
        </Button>
      </div>

      {stats?.cost_alert && (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>
            AI cost today is {dollars(cost)}, above the limit of{' '}
            {dollars(stats.cost_alert_threshold)}.
          </AlertDescription>
        </Alert>
      )}

      <StatGroup className="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Calls"
          value={figure(calls)}
          hint={known && calls > 0 && `${dollars(cost / calls, 4)} per call`}
        />
        <Stat
          label="Tokens"
          value={figure(tokens.toLocaleString('en-IN'))}
          hint={known && tokens > 0 && `${dollars(cost / tokens, 6)} per token`}
        />
        <Stat
          label="Estimated cost"
          value={figure(dollars(cost))}
          tone={stats?.cost_alert && !failed ? 'critical' : 'neutral'}
          hint={
            known &&
            `${((cost / stats.cost_alert_threshold) * 100).toFixed(1)}% of the ${dollars(stats.cost_alert_threshold)} limit`
          }
        />
        <Stat
          label="Average response time"
          value={figure(stats ? `${stats.average_response_time_ms} ms` : '0 ms')}
        />
      </StatGroup>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {CHARTS.map(({ key, title, color, text }) => (
          <ChartPanel
            key={key}
            title={title}
            resource={`AI ${title.toLowerCase()} today`}
            isLoading={isLoading && metrics.length === 0}
            isError={failed}
            onRetry={() => void refetch()}
            isEmpty={chartData.length === 0}
            empty="No AI use recorded today"
            table={{
              columns: ['Time', title],
              rows: chartData.map((row) => [row.time, text(row[key])]),
            }}
            height={200}
          >
            {(R) => (
              <R.BarChart data={chartData}>
                <R.CartesianGrid {...gridProps} />
                <R.XAxis dataKey="time" {...axisProps} />
                <R.YAxis width={56} tickFormatter={text} {...axisProps} />
                <R.Tooltip {...tooltipProps} formatter={(value: number) => text(value)} />
                <R.Bar dataKey={key} name={title} fill={color} radius={[4, 4, 0, 0]} />
              </R.BarChart>
            )}
          </ChartPanel>
        ))}
      </div>

      <p className="text-sm text-muted-foreground">
        Recorded each time an AI feature is used. The cost limit is set with{' '}
        <code className="[overflow-wrap:anywhere]">VITE_AI_COST_ALERT_THRESHOLD</code>.
      </p>
    </div>
  );
}
