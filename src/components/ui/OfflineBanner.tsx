import { WifiOff } from 'lucide-react';
import { useOfflineSync } from '@/hooks/useOfflineSync';

/**
 * ADR-0013: visible offline state for ward staff. Bedside documentation keeps
 * working; critical actions fail closed until the connection returns.
 */
export function OfflineBanner() {
  const { isOnline, pendingActionCount } = useOfflineSync();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="flex items-start gap-3 border-t-2 border-warning bg-warning-subtle px-4 py-3 text-sm lg:px-6"
    >
      <WifiOff className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" />
      <p className="max-w-[90ch]">
        <strong className="font-semibold">
          You are offline
          {pendingActionCount > 0 &&
            `, ${pendingActionCount} ${pendingActionCount === 1 ? 'change' : 'changes'} waiting on this device`}
          .
        </strong>{' '}
        Vitals and nursing notes are saved here and sync when the connection returns. Dispensing,
        discharge release and billing finalisation need a connection for their safety checks.
      </p>
    </div>
  );
}
