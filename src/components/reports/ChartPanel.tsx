import type { ReactElement } from 'react';

import { DataError } from '@/components/common/DataStatus';
import { useRecharts } from '@/components/ui/lazy-chart';
import { Skeleton } from '@/components/ui/skeleton';
import { FiguresTable, PanelHeading } from './ReportView';
import type { ReportTable } from './reportTable';

type Recharts = typeof import('recharts');

/** The colours of a chart's series, in this fixed order: it was checked for colour-blind readers. */
export const SERIES = [
  'hsl(var(--chart-1))',
  'hsl(var(--chart-2))',
  'hsl(var(--chart-3))',
  'hsl(var(--chart-4))',
] as const;

export const axisProps = {
  tick: { fill: 'hsl(var(--muted-foreground))', fontSize: 12 },
  tickLine: false,
  axisLine: false,
} as const;
export const gridProps = { stroke: 'hsl(var(--border))', vertical: false } as const;
export const barProps = { maxBarSize: 24, isAnimationActive: false } as const;
export const tooltipProps = {
  cursor: { fill: 'hsl(var(--muted))' },
  isAnimationActive: false,
  contentStyle: {
    backgroundColor: 'hsl(var(--popover))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '8px',
    color: 'hsl(var(--popover-foreground))',
  },
  itemStyle: { color: 'hsl(var(--popover-foreground))' },
} as const;
export const legendProps = {
  iconType: 'circle',
  iconSize: 10,
  wrapperStyle: { fontSize: 12 },
  formatter: (name: string) => <span className="text-foreground">{name}</span>,
} as const;

const CHART_HEIGHT = 280;
/** The chart with "Show as table" under it. */
const PANEL_HEIGHT = CHART_HEIGHT + 32;

interface ChartPanelProps {
  title: string;
  /** What the chart helps to decide. */
  note: string;
  /** Used in "Could not load …". */
  resource: string;
  /** The same figures as text. Leave it out while they load. */
  table?: ReportTable;
  isError: boolean;
  onRetry: () => void;
  /** Said when there are no rows. */
  empty: string;
  /** One day has one row, and one row needs no chart. */
  isOneDay?: boolean;
  children: (recharts: Recharts) => ReactElement;
}

/** A chart with its loading, failed and empty states, and the same figures as a table. */
export function ChartPanel({
  title,
  note,
  resource,
  table,
  isError,
  onRetry,
  empty,
  isOneDay = false,
  children,
}: ChartPanelProps) {
  const { components, loading } = useRecharts();

  const renderFigures = () => {
    if (isError) return <DataError resource={resource} onRetry={onRetry} />;
    if (!table || (loading && !isOneDay)) {
      return (
        <Skeleton
          role="status"
          aria-label={`Loading ${resource}`}
          style={{ height: isOneDay ? 80 : PANEL_HEIGHT }}
        />
      );
    }
    if (table.rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
    if (isOneDay || table.rows.length === 1 || !components) return <FiguresTable table={table} />;
    return (
      <>
        {/* Recharts parks a hidden tooltip past the right edge, which made the page scroll sideways. */}
        <div
          role="img"
          className="overflow-x-clip"
          aria-label={`Chart: ${title}. The same figures are in the table below.`}
        >
          <components.ResponsiveContainer width="100%" height={CHART_HEIGHT}>
            {children(components)}
          </components.ResponsiveContainer>
        </div>
        <details className="mt-3 text-sm">
          <summary className="w-fit cursor-pointer rounded font-medium text-primary">
            Show as table
          </summary>
          <FiguresTable table={table} className="mt-2" />
        </details>
      </>
    );
  };

  return (
    <section className="surface min-w-0">
      <PanelHeading title={title} note={note} />
      <div className="p-4">{renderFigures()}</div>
    </section>
  );
}
