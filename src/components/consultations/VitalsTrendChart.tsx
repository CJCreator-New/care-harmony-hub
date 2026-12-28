import { LineChart as LineChartIcon } from 'lucide-react';

import { EmptyState } from '@/components/ui/empty-state';
import { useRecharts } from '@/components/ui/lazy-chart';
import { Skeleton } from '@/components/ui/skeleton';

interface VitalsData {
  date: string;
  bp_systolic: number;
  bp_diastolic: number;
  pulse: number;
  /** In °F. */
  temperature: number;
  oxygen_saturation: number;
}

interface Props {
  data?: VitalsData[];
}

/** One chart per unit, so no two measurements share an axis they do not belong on. */
const CHARTS: { title: string; unit: string; series: { key: keyof VitalsData; name: string }[] }[] =
  [
    {
      title: 'Blood pressure',
      unit: 'mmHg',
      series: [
        { key: 'bp_systolic', name: 'Systolic' },
        { key: 'bp_diastolic', name: 'Diastolic' },
      ],
    },
    { title: 'Heart rate', unit: 'bpm', series: [{ key: 'pulse', name: 'Heart rate' }] },
    { title: 'Temperature', unit: '°F', series: [{ key: 'temperature', name: 'Temperature' }] },
    {
      title: 'Oxygen saturation',
      unit: '%',
      series: [{ key: 'oxygen_saturation', name: 'SpO₂' }],
    },
  ];

const TICK = { fill: 'hsl(var(--muted-foreground))', fontSize: 12 };

/** Past vitals of this patient. Shows nothing but an empty state until real readings are passed in. */
export function VitalsTrendChart({ data }: Props) {
  const { components: Recharts } = useRecharts();

  if (!data?.length) {
    return (
      <EmptyState
        size="sm"
        icon={LineChartIcon}
        title="No trend to show"
        description="Earlier readings are not linked to this consultation. Current vitals are at the top of the page."
      />
    );
  }

  return (
    <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
      {CHARTS.map((chart) => (
        <figure key={chart.title} className="min-w-0">
          <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
            <span className="font-medium">
              {chart.title}{' '}
              <span className="font-normal text-muted-foreground">({chart.unit})</span>
            </span>
            {chart.series.length > 1 && (
              <span className="flex gap-3 text-xs text-muted-foreground">
                {chart.series.map((series, index) => (
                  <span key={series.key} className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-0.5 w-3"
                      style={{ backgroundColor: `hsl(var(--chart-${index + 1}))` }}
                    />
                    {series.name}
                  </span>
                ))}
              </span>
            )}
          </figcaption>
          <div className="mt-2 h-40">
            {!Recharts ? (
              <Skeleton className="size-full" />
            ) : (
              <Recharts.ResponsiveContainer width="100%" height="100%">
                <Recharts.LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <Recharts.CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                  <Recharts.XAxis dataKey="date" tick={TICK} tickLine={false} axisLine={false} />
                  <Recharts.YAxis
                    width={36}
                    domain={['auto', 'auto']}
                    tick={TICK}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Recharts.Tooltip
                    formatter={(value: number) => `${value} ${chart.unit}`}
                    contentStyle={{
                      backgroundColor: 'hsl(var(--popover))',
                      borderColor: 'hsl(var(--border))',
                      borderRadius: 8,
                      color: 'hsl(var(--popover-foreground))',
                      fontSize: 12,
                    }}
                  />
                  {chart.series.map((series, index) => (
                    <Recharts.Line
                      key={series.key}
                      type="linear"
                      dataKey={series.key}
                      name={series.name}
                      stroke={`hsl(var(--chart-${index + 1}))`}
                      strokeWidth={2}
                      dot={{ r: 3, fill: `hsl(var(--chart-${index + 1}))` }}
                      activeDot={{ r: 5 }}
                      isAnimationActive={false}
                    />
                  ))}
                </Recharts.LineChart>
              </Recharts.ResponsiveContainer>
            )}
          </div>
        </figure>
      ))}
    </div>
  );
}
