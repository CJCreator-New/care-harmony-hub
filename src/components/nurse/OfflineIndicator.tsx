import { RefreshCw, WifiOff } from 'lucide-react';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { Alert, AlertDescription } from '@/components/ui/alert';

export function OfflineIndicator() {
  const { isOnline, pendingActionCount } = useOfflineSync();

  if (isOnline && pendingActionCount === 0) {
    return null; // Online and no pending actions — hide banner
  }

  const actions = `${pendingActionCount} offline ${pendingActionCount === 1 ? 'action' : 'actions'}`;

  if (!isOnline) {
    return (
      <Alert variant="destructive">
        <WifiOff />
        <AlertDescription>
          <strong>You are offline.</strong> Changes sync when you reconnect.
          {pendingActionCount > 0 && ` ${actions} waiting.`}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert variant="warning" role="status">
      <RefreshCw />
      <AlertDescription>
        <strong>Syncing.</strong> {actions} being uploaded.
      </AlertDescription>
    </Alert>
  );
}
