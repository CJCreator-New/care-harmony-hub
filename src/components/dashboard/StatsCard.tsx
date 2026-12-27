import type { LucideIcon } from 'lucide-react';

import { Stat, type StatTone } from '@/components/ui/stat-group';
import { cn } from '@/lib/utils';

/**
 * Shortens large figures the way Indian readers count them.
 * Examples: 42 -> "42", 1234 -> "1.2k", 150000 -> "1.5 L", 12000000 -> "1.2 Cr"
 */
export function formatStatValue(value: number): string {
  if (value >= 10_000_000) return `${(value / 10_000_000).toFixed(1)} Cr`;
  if (value >= 100_000) return `${(value / 100_000).toFixed(1)} L`;
  if (value >= 10_000) return `${Math.round(value / 1_000)}k`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return value.toLocaleString('en-IN');
}

interface StatsCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  trend?: {
    value: number;
    isPositive: boolean;
  };
  variant?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
  /** When true, numeric values are compact-formatted (e.g. 1200 -> "1.2k"). */
  formatNumbers?: boolean;
  className?: string;
}

// Only figures that ask for action take colour, and only when there is something to act on.
const TONE: Partial<Record<NonNullable<StatsCardProps['variant']>, StatTone>> = {
  danger: 'critical',
  warning: 'warning',
};

/** One figure on its own surface. For three or more in a row use `StatGroup`, which reads as one strip. */
export function StatsCard({
  title,
  value,
  subtitle,
  icon,
  trend,
  variant = 'default',
  formatNumbers = false,
  className,
}: StatsCardProps) {
  const text =
    typeof value === 'number'
      ? formatNumbers
        ? formatStatValue(value)
        : value.toLocaleString('en-IN')
      : value;
  const needsAction = typeof value === 'number' ? value > 0 : false;

  return (
    <dl className={cn('surface', className)}>
      <Stat
        label={title}
        value={text}
        hint={subtitle}
        icon={icon}
        trend={trend}
        tone={(needsAction && TONE[variant]) || 'neutral'}
      />
    </dl>
  );
}
