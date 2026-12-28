import { useCallback, useState } from 'react';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';

export function SyncProgressPanel() {
  const { cache, isOnline, syncData, pendingActionCount } = useOfflineSync();
  const { toast } = useToast();
  const [isSyncing, setIsSyncing] = useState(false);

  const handleManualSync = useCallback(async () => {
    if (!isOnline) {
      toast({
        title: 'Nothing synced',
        description: 'You are offline. Records sync when the connection returns.',
        variant: 'destructive',
      });
      return;
    }

    setIsSyncing(true);
    try {
      await syncData();
      toast({
        title: 'Sync finished',
        description: 'Anything the server did not accept is still waiting on this device.',
      });
    } catch (error) {
      toast({
        title: 'Sync failed',
        description: error instanceof Error ? error.message : 'Try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSyncing(false);
    }
  }, [isOnline, syncData, toast]);

  const totalRecords =
    (cache.vitals?.length || 0) +
    (cache.medications?.length || 0) +
    (cache.patientData?.length || 0);

  const waiting = `${pendingActionCount} ${pendingActionCount === 1 ? 'action is' : 'actions are'} waiting to sync.`;

  return (
    <section
      aria-labelledby="sync-title"
      className="flex flex-wrap items-start justify-between gap-4"
    >
      <div className="max-w-prose space-y-1">
        <h2 id="sync-title" className="text-base font-semibold">
          {isOnline ? 'Online' : 'Offline'}
          {', '}
          {pendingActionCount === 0
            ? 'nothing is waiting to sync'
            : `${pendingActionCount} waiting`}
        </h2>
        <p className="text-sm text-muted-foreground">
          {pendingActionCount === 0
            ? `${totalRecords} records are kept on this device: ${cache.vitals?.length || 0} vitals, ${cache.medications?.length || 0} medications, ${cache.patientData?.length || 0} patients.`
            : isOnline
              ? waiting
              : `${waiting} They sync automatically when you reconnect.`}
        </p>
        <p className="text-sm text-muted-foreground">
          Encrypted on this device for your signed-in session and erased when you sign out.
        </p>
      </div>
      {pendingActionCount > 0 && (
        <Button
          variant="outline"
          onClick={handleManualSync}
          loading={isSyncing}
          disabled={!isOnline}
        >
          Sync now
        </Button>
      )}
    </section>
  );
}
