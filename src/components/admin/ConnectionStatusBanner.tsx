import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { RefreshCw, WifiOff } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useRealtimeConnectionStatus } from '@/hooks/useRealtimeConnectionStatus';
import { cn } from '@/lib/utils';

export interface ConnectionStatusBannerProps {
  logToDatabase?: boolean;
  showOnlyWhenDisconnected?: boolean;
  className?: string;
}

/** Tells staff that live updates have stopped, because a list that silently goes stale is a clinical risk. */
export function ConnectionStatusBanner({
  logToDatabase = true,
  showOnlyWhenDisconnected = true,
  className,
}: ConnectionStatusBannerProps) {
  const [isVisible, setIsVisible] = useState(false);
  const status = useRealtimeConnectionStatus(logToDatabase, undefined, () => setIsVisible(false));

  useEffect(() => {
    if (!status.isConnected) {
      setIsVisible(true);
      return;
    }
    const hideTimer = setTimeout(() => setIsVisible(false), 3000);
    return () => clearTimeout(hideTimer);
  }, [status.isConnected]);

  if (!isVisible || (showOnlyWhenDisconnected && status.isConnected)) return null;

  if (status.isConnected) {
    return (
      <p
        role="status"
        className={cn(
          'border-t-2 border-success bg-success-subtle px-4 py-3 text-sm lg:px-6',
          className
        )}
      >
        Live updates are back.
      </p>
    );
  }

  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t-2 border-warning bg-warning-subtle px-4 py-3 text-sm lg:px-6',
        className
      )}
    >
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        <WifiOff className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
        <div>
          <p>
            <strong className="font-semibold">Live updates paused.</strong> New results and queue
            changes may be missing. Reconnecting, attempt {status.retryAttempt} of 10.
          </p>
          {(status.lastDisconnectedAt || status.error) && (
            <details className="mt-1 text-muted-foreground">
              <summary className="w-fit cursor-pointer rounded-md">Connection details</summary>
              {status.lastDisconnectedAt && (
                <p>Lost at {format(status.lastDisconnectedAt, 'HH:mm:ss')}.</p>
              )}
              {status.error && <p>{status.error.message}</p>}
              <p>
                {status.disconnectCount} disconnects this session. Next attempt in{' '}
                {Math.round(status.retryDelayMs / 1000)} s.
              </p>
            </details>
          )}
        </div>
      </div>
      <Button variant="outline" onClick={() => window.location.reload()}>
        <RefreshCw aria-hidden="true" />
        Refresh page
      </Button>
    </div>
  );
}

export default ConnectionStatusBanner;
