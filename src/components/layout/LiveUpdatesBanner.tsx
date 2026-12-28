import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLiveUpdates } from '@/hooks/useLiveUpdates';

/** Tells staff that live updates have stopped, because a list that silently goes stale is a clinical risk. */
export function LiveUpdatesBanner() {
  const { pausedSince } = useLiveUpdates();
  const queryClient = useQueryClient();
  const [isReading, setIsReading] = useState(false);

  if (!pausedSince) return null;

  const readAgain = async () => {
    setIsReading(true);
    try {
      await queryClient.invalidateQueries({ refetchType: 'active' });
    } finally {
      setIsReading(false);
    }
  };

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t-2 border-warning bg-warning-subtle px-4 py-3 text-sm lg:px-6"
    >
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        <WifiOff className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
        <p className="max-w-[90ch]">
          <strong className="font-semibold">
            Live updates paused since {format(pausedSince, 'HH:mm')}.
          </strong>{' '}
          New results and queue changes may be missing. They come back by themselves when the
          connection returns.
        </p>
      </div>
      <Button variant="outline" onClick={() => void readAgain()} loading={isReading}>
        <RefreshCw aria-hidden="true" />
        Update now
      </Button>
    </div>
  );
}
