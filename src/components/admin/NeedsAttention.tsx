import { ChevronRight, CircleAlert, CircleCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

import { DataError } from '@/components/common/DataStatus';
import { formatWait, minutesWaited } from '@/components/queue/waitTime';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useAdminAttention } from '@/hooks/useAdminStats';

/** "a, b and c" */
const inWords = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

/** Days once it is long: "31 h 20 min" says less than "1 day". */
function waitedFor(since: string): string {
  const minutes = minutesWaited(since);
  const days = Math.floor(minutes / (24 * 60));
  return days === 0 ? formatWait(minutes) : `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** What an admin must act on or pass on now. Each row opens the page where the work is. */
export function NeedsAttention() {
  const items = useAdminAttention();
  const failed = items.filter((item) => item.isError);
  const isLoading = items.some((item) => !item.isError && item.text === undefined);
  const open = items.filter((item) => !item.isError && item.text);

  return (
    <section aria-labelledby="needs-attention" className="space-y-3" aria-busy={isLoading}>
      <h2 id="needs-attention" className="text-base font-semibold">
        Needs attention
      </h2>

      {/* Only when all are read: a box that grows with each failure pushes the rest down. */}
      {!isLoading && failed.length > 0 && (
        <DataError
          resource={inWords(failed.map((item) => item.resource))}
          onRetry={() => failed.forEach((item) => item.refetch())}
        />
      )}

      {isLoading ? (
        <div className="surface divide-y" role="status" aria-label="Loading what needs attention">
          {['a', 'b', 'c'].map((key) => (
            <div key={key} className="px-4 py-3">
              <Skeleton className="h-11 w-full" />
            </div>
          ))}
        </div>
      ) : open.length > 0 ? (
        <ul className="surface divide-y overflow-hidden">
          {open.map(({ resource, path, text, since, isUrgent }) => (
            <li key={resource}>
              <Link
                to={path}
                className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors duration-press hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                {isUrgent && (
                  <CircleAlert className="size-5 shrink-0 text-destructive" aria-label="Urgent" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">{text}</span>
                  {since && (
                    <span className="block text-sm tabular-nums text-muted-foreground">
                      Longest wait {waitedFor(since)}
                    </span>
                  )}
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        failed.length === 0 && (
          <div className="surface">
            <EmptyState
              icon={CircleCheck}
              title="Nothing needs you now"
              description={`We checked ${inWords(items.map((item) => item.resource))}.`}
            />
          </div>
        )
      )}
    </section>
  );
}
