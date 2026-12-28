import { cn } from '@/lib/utils';

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "relative overflow-hidden rounded-md bg-accent after:absolute after:inset-0 after:-translate-x-full after:bg-gradient-to-r after:from-transparent after:via-card/60 after:to-transparent after:content-[''] motion-safe:after:animate-shimmer",
        className
      )}
      {...props}
    />
  );
}

function SkeletonTable({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  const headerKeys = Array.from({ length: columns }, (_, i) => `header-${i}`);
  const rowKeys = Array.from({ length: rows }, (_, i) => `row-${i}`);
  const columnKeys = Array.from({ length: columns }, (_, i) => `col-${i}`);
  return (
    <div className="surface overflow-hidden">
      {/* Header */}
      <div className="border-b bg-muted/50 p-4">
        <div className="flex gap-4">
          {headerKeys.map((key) => (
            <Skeleton key={key} className="h-4 flex-1" />
          ))}
        </div>
      </div>
      {/* Rows */}
      <div className="divide-y">
        {rowKeys.map((rowKey) => (
          <div key={rowKey} className="flex gap-4 p-4">
            {columnKeys.map((colKey) => (
              <Skeleton key={`${rowKey}-${colKey}`} className="h-4 flex-1" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function SkeletonList({ items = 5 }: { items?: number }) {
  const itemKeys = Array.from({ length: items }, (_, i) => `item-${i}`);
  return (
    <div className="space-y-3">
      {itemKeys.map((key) => (
        <div key={key} className="surface flex items-center gap-4 p-4">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex-1">
            <Skeleton className="h-4 w-1/3 mb-2" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-8 w-20" />
        </div>
      ))}
    </div>
  );
}

function SkeletonForm({ fields = 4 }: { fields?: number }) {
  const fieldKeys = Array.from({ length: fields }, (_, i) => `field-${i}`);
  return (
    <div className="space-y-4">
      {fieldKeys.map((key) => (
        <div key={key} className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-full" />
        </div>
      ))}
      <Skeleton className="h-10 w-32" />
    </div>
  );
}

export { Skeleton, SkeletonTable, SkeletonList, SkeletonForm };
