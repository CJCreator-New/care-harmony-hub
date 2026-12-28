import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { TrendingDown, TrendingUp } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * Figures for one page, in one bordered strip instead of a card each. Columns follow the
 * container, not the viewport, so the strip works in a side panel as well as full width. Each cell
 * outlines itself into the 1px gap, so an incomplete last row leaves plain surface, not a grey block.
 */
export function StatGroup({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDListElement>) {
  return (
    <dl
      className={cn(
        'surface grid grid-cols-[repeat(auto-fit,minmax(min(9.5rem,100%),1fr))] gap-px overflow-hidden [&>*]:outline [&>*]:outline-1 [&>*]:outline-border',
        props.hidden && 'hidden',
        className
      )}
      {...props}
    >
      {children}
    </dl>
  );
}

export type StatTone = 'neutral' | 'critical' | 'warning' | 'success' | 'info';

const TONE_TEXT: Record<StatTone, string> = {
  neutral: 'text-foreground',
  critical: 'text-destructive',
  warning: 'text-warning',
  success: 'text-success',
  info: 'text-info',
};

interface StatProps {
  label: string;
  /** A formatted figure, or a skeleton or dash from `StatValue`. */
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  /** Colour means "this needs someone". Leave neutral otherwise, zero included. */
  tone?: StatTone;
  trend?: { value: number; isPositive: boolean };
  /** Makes the whole cell a filter or a link. */
  onClick?: () => void;
  pressed?: boolean;
  className?: string;
}

export function Stat({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'neutral',
  trend,
  onClick,
  pressed,
  className,
}: StatProps) {
  const TrendIcon = trend?.isPositive ? TrendingUp : TrendingDown;
  return (
    <div
      className={cn(
        'relative flex min-w-0 flex-col gap-1 px-4 py-3',
        onClick &&
          'transition-colors duration-press hover:!bg-muted has-[:focus-visible]:!bg-muted',
        pressed && '!bg-primary-subtle',
        className
      )}
    >
      <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {Icon && <Icon className="size-3.5 shrink-0" aria-hidden="true" />}
        {onClick ? (
          <button
            type="button"
            data-compact
            aria-pressed={pressed}
            onClick={onClick}
            className="truncate text-left after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
          >
            {label}
          </button>
        ) : (
          <span className="truncate" title={label}>
            {label}
          </span>
        )}
      </dt>
      <dd className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className={cn('text-2xl font-semibold tabular-nums', TONE_TEXT[tone])} data-numeric>
          {value}
        </span>
        {trend && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <TrendIcon className="size-3.5" aria-hidden="true" />
            <span className="sr-only">{trend.isPositive ? 'Up' : 'Down'}</span>
            {trend.value}%
          </span>
        )}
        {hint && <span className="min-w-0 text-xs text-muted-foreground">{hint}</span>}
      </dd>
    </div>
  );
}
