import type { ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/** Shown in place of a number when its data could not be loaded. Never "0". */
export const DATA_UNAVAILABLE = '—';

interface DataErrorProps {
  /** Human name of the failed data, e.g. "pending prescriptions". */
  resource: string;
  onRetry?: () => void;
  className?: string;
}

/**
 * Explicit error state for a failed query. Announced to assistive tech via
 * role="alert" and always offers Retry when a retry handler is supplied.
 */
export function DataError({ resource, onRetry, className }: DataErrorProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-destructive-border bg-destructive-subtle p-4 text-sm',
        className
      )}
    >
      <p className="flex min-w-0 items-start gap-2">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
        <span>Could not load {resource}.</span>
      </p>
      {onRetry && (
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

interface DataStatusProps {
  isLoading: boolean;
  isError: boolean;
  /** Human name of the data, used in the error and loading labels. */
  resource: string;
  onRetry?: () => void;
  loadingClassName?: string;
  children: ReactNode;
}

/**
 * Renders the error state, then the loading state, and only then the children.
 * Children must render "nothing to show" messages only for a successful result.
 */
export function DataStatus({
  isLoading,
  isError,
  resource,
  onRetry,
  loadingClassName,
  children,
}: DataStatusProps) {
  if (isError) {
    return <DataError resource={resource} onRetry={onRetry} />;
  }
  if (isLoading) {
    return (
      <Skeleton
        role="status"
        aria-label={`Loading ${resource}`}
        className={cn('h-16 w-full', loadingClassName)}
      />
    );
  }
  return <>{children}</>;
}

interface StatValueProps {
  isLoading: boolean;
  isError: boolean;
  /** Only rendered on success. */
  value: ReactNode;
  resource?: string;
}

/**
 * Value for a stat card. Shows a skeleton while loading and a dash (with an
 * accessible label) on error, so a failed count is never displayed as 0.
 */
export function StatValue({ isLoading, isError, value, resource }: StatValueProps) {
  if (isLoading) {
    return (
      <Skeleton role="status" aria-label={`Loading ${resource ?? 'value'}`} className="h-8 w-16" />
    );
  }
  if (isError) {
    return (
      <span aria-label={`${resource ?? 'Value'} unavailable`} title="Data unavailable">
        {DATA_UNAVAILABLE}
      </span>
    );
  }
  return <>{value}</>;
}

/**
 * Text for a StatsCard value (which accepts only strings or numbers).
 * Error gives a dash, loading gives "...", and success gives the count, never 0 on failure.
 */
export function displayStat({
  isLoading,
  isError,
  value,
}: {
  isLoading: boolean;
  isError: boolean;
  value: number | null | undefined;
}): string {
  if (isError) return DATA_UNAVAILABLE;
  if (isLoading) return '...';
  return String(value ?? 0);
}
