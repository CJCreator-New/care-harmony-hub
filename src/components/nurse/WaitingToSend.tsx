import { useState } from 'react';
import { format } from 'date-fns';
import {
  pendingActionTitle as titleOf,
  useOfflineSync,
  type PendingAction,
} from '@/hooks/useOfflineSync';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

/** Vitals that are only on this device. Nothing is shown when there are none. */
export function WaitingToSend() {
  const { cache, isOnline, syncData, removePendingAction } = useOfflineSync();
  const [isSending, setIsSending] = useState(false);
  const [removing, setRemoving] = useState<PendingAction | null>(null);
  const waiting = cache.pendingActions;

  if (waiting.length === 0) return null;

  const send = async () => {
    setIsSending(true);
    try {
      await syncData();
    } finally {
      setIsSending(false);
    }
  };

  return (
    <section
      aria-labelledby="waiting-to-send"
      className="space-y-3 rounded-xl border border-warning-border bg-warning-subtle p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-prose">
          <h2 id="waiting-to-send" className="text-base font-semibold">
            Only on this device: {waiting.length}
          </h2>
          <p className="text-sm">
            Doctors cannot see these yet.{' '}
            {isOnline
              ? 'Do not sign out before they are sent.'
              : 'They are sent when the connection returns. Do not sign out before that.'}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => void send()}
          loading={isSending}
          disabled={!isOnline}
        >
          Send now
        </Button>
      </div>
      <ul className="divide-y rounded-xl border bg-card">
        {waiting.map((action) => (
          <li
            key={action.id}
            className="flex min-h-11 items-center justify-between gap-3 py-1 pl-4 pr-2 text-sm"
          >
            <span className="min-w-0 break-words">
              {titleOf(action)}, {format(new Date(action.timestamp), 'd MMM, HH:mm')}
              {action.retryCount > 0 && (
                <span className="font-medium text-destructive">. The last try failed</span>
              )}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0 touch:min-h-11"
              onClick={() => setRemoving(action)}
            >
              Remove
              <span className="sr-only">: {titleOf(action)}</span>
            </Button>
          </li>
        ))}
      </ul>

      <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove without sending?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing && titleOf(removing)}. It was never saved to the record and cannot be
              brought back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (removing) removePendingAction(removing.id);
                setRemoving(null);
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
