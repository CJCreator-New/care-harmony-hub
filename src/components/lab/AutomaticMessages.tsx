import { format } from 'date-fns';

import { DataError } from '@/components/common/DataStatus';
import { Skeleton } from '@/components/ui/skeleton';
import { useAutomaticMessages } from '@/hooks/useLabOrders';

type Message = NonNullable<ReturnType<typeof useAutomaticMessages>['data']>['messages'][number];

const LEVELS = [
  { level: 'primary', who: 'Ordering doctor' },
  { level: 'on_call', who: 'On-call doctor' },
  { level: 'er', who: 'Emergency department' },
];

const clock = (at: string) => format(new Date(at), 'HH:mm');
/** The server looks once a minute. After this it is late, and nobody should count on it. */
const LATE_AFTER_MS = 2 * 60_000;

function whatHappened({ status, scheduled_for, dispatched_at }: Message): string {
  if (status === 'dispatched')
    return `notice sent${dispatched_at ? ` at ${clock(dispatched_at)}` : ''}`;
  if (status === 'failed') return 'notice not sent, phone them';
  if (status === 'cancelled') return 'stopped';
  return Date.now() - Date.parse(scheduled_for) > LATE_AFTER_MS
    ? `notice was due at ${clock(scheduled_for)} and is not sent, phone them`
    : `notice due at ${clock(scheduled_for)}`;
}

/** Whom the app has told about a critical result, as the server recorded it. Nothing is assumed. */
export function AutomaticMessages({ orderId }: { orderId: string }) {
  const { data, isPending, isError, refetch } = useAutomaticMessages(orderId);
  if (isError)
    return <DataError resource="who was told by the app" onRetry={() => void refetch()} />;
  if (isPending)
    return <Skeleton role="status" aria-label="Loading who was told by the app" className="h-20" />;
  const rows = LEVELS.flatMap(({ level, who }) =>
    (data?.messages ?? [])
      .filter(({ escalation_level }) => escalation_level === level)
      .map((message) => ({ id: message.id, who, text: whatHappened(message) }))
  );
  return (
    <section aria-label="Told by the app" className="rounded-lg border px-4 py-3 text-sm">
      <p className="font-medium">Told by the app</p>
      {rows.length > 0 ? (
        <ul>
          {rows.map(({ id, who, text }) => (
            <li key={id}>
              {who}: {text}
            </li>
          ))}
        </ul>
      ) : (
        <p>The app is not telling anybody about this result by itself. Phone the doctor now.</p>
      )}
    </section>
  );
}
