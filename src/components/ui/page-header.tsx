import * as React from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLElement>, 'title'> {
  /** Names the place, not the greeting: "Queue", "Kavitha Ramanathan". */
  title: React.ReactNode;
  /** One line of live context. Leave it out when it would only restate the title. */
  description?: React.ReactNode;
  /** Holds the line while the description loads, so the page below does not jump when it arrives. */
  descriptionPending?: boolean;
  /** Badges or identifiers that qualify the title. */
  meta?: React.ReactNode;
  /** Primary action last, so it sits at the edge. At most one `default` button. */
  actions?: React.ReactNode;
}

/** Every page starts with this. It renders the page's only h1. */
export function PageHeader({
  title,
  description,
  descriptionPending,
  meta,
  actions,
  className,
  ...props
}: PageHeaderProps) {
  // Once the line has been shown it keeps its height, so a failed load does not pull the page up.
  const hasLine = React.useRef(false);
  if (description || descriptionPending) hasLine.current = true;

  return (
    <header
      className={cn('flex flex-wrap items-end justify-between gap-x-6 gap-y-4', className)}
      {...props}
    >
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 break-words text-2xl font-semibold">{title}</h1>
          {meta}
        </div>
        {descriptionPending ? (
          <div className="mt-1 text-sm" aria-hidden="true">
            <Skeleton className="inline-block h-[1em] w-36 align-middle" />
          </div>
        ) : (
          hasLine.current && (
            <p className="mt-1 max-w-measure text-sm text-muted-foreground">
              {description || '\u00a0'}
            </p>
          )
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
