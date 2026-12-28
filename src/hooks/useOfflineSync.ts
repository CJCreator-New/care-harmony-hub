import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { format } from 'date-fns';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { devLog } from '@/utils/sanitize';
import {
  getOfflineSyncStore,
  isOfflineReplayAllowed,
  MAX_RETRY_ATTEMPTS,
  normalizeOfflineTable,
  toLiveVitalsRow,
  type ActionExecutor,
  type OfflineCacheKind,
  type OfflineEvent,
  type PendingAction,
  type SyncStatus,
} from '@/modules/offline-store';
import { supabase } from '@/integrations/supabase/client';
import { registerUnsentWork } from '@/lib/session/unsentWork';

/**
 * SECF-06: offline caches and the pending-write queue live in an encrypted,
 * session-scoped IndexedDB store (`@/modules/offline-store`), never in
 * localStorage. All hook instances share one store.
 */

export type { PendingAction };

export interface OfflineCache {
  patientData: Record<string, unknown>[];
  vitals: Record<string, unknown>[];
  medications: Record<string, unknown>[];
  syncStatus: SyncStatus;
  pendingActions: PendingAction[];
}

interface ReplayResult {
  error: { message?: string; code?: string } | null;
}

interface ReplayQuery {
  insert(data: Record<string, unknown>): PromiseLike<ReplayResult>;
  update(data: Record<string, unknown>): {
    eq(column: string, value: string): PromiseLike<ReplayResult>;
  };
  delete(): { eq(column: string, value: string): PromiseLike<ReplayResult> };
}

const replayClient = supabase as unknown as { from(table: string): ReplayQuery };

/**
 * Replays a queued bedside write against Supabase (ADR-0013). Only the
 * whitelisted low-risk tables are replayed; anything else fails closed and
 * stays in the encrypted queue. Payloads are never logged.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The row is there already: an earlier attempt arrived, but its answer did not. */
const ALREADY_SAVED = '23505';

/** The offline form used to ask for a "patient ID", so an old entry may hold the MRN. */
async function patientIdFor(value: unknown): Promise<string | null> {
  if (typeof value !== 'string' || !value.trim()) return null;
  if (UUID.test(value)) return value;
  const { data } = await supabase
    .from('patients')
    .select('id')
    .ilike('mrn', value.trim().replace(/[%_\\]/g, '\\$&'))
    .limit(2);
  return data?.length === 1 ? data[0].id : null;
}

/** `client_recorded_at` comes with supabase/migrations/20261113000001, which may not be installed. */
const lacksDeviceTime = (error: ReplayResult['error']) =>
  !!error?.message?.includes('client_recorded_at') &&
  (error.code === 'PGRST204' || error.code === '42703');

async function replayVitals(data: Record<string, unknown>): Promise<boolean> {
  const row = toLiveVitalsRow(data);
  if (!row) return true; // An old entry with no reading in it: nothing to save.
  const patientId = await patientIdFor(row.patient_id);
  if (!patientId) return false;
  // `recorded_at` is when the reading was taken, so an entry sent hours later is still in order.
  const vitals = {
    ...row,
    patient_id: patientId,
    ...(row.client_recorded_at ? { recorded_at: row.client_recorded_at } : {}),
  };
  let { error } = await replayClient.from('vital_signs').insert(vitals);
  if (lacksDeviceTime(error)) {
    const { client_recorded_at: _deviceTime, ...live } = vitals as Record<string, unknown>;
    ({ error } = await replayClient.from('vital_signs').insert(live));
  }
  return !error || error.code === ALREADY_SAVED;
}

const replayAction: ActionExecutor = async (action) => {
  const table = normalizeOfflineTable(action.table);
  if (!isOfflineReplayAllowed(table)) {
    devLog(`[offline-sync] refused replay for non-whitelisted table (${action.id})`);
    return false;
  }

  const recordId = typeof action.data.id === 'string' ? action.data.id : null;
  const payload = { ...action.data };
  if (recordId) delete payload.id;

  try {
    if (table === 'vital_signs' && action.type === 'create') {
      const saved = await replayVitals(action.data);
      if (!saved) devLog(`[offline-sync] replay failed for ${action.type} (${action.id})`);
      return saved;
    }

    let result: ReplayResult;
    if (action.type === 'create') {
      result = await replayClient.from(table).insert(action.data);
    } else if (action.type === 'update') {
      if (!recordId) return false;
      result = await replayClient.from(table).update(payload).eq('id', recordId);
    } else {
      if (!recordId) return false;
      result = await replayClient.from(table).delete().eq('id', recordId);
    }

    if (result.error) {
      devLog(`[offline-sync] replay failed for ${action.type} (${action.id})`);
      return false;
    }
    return true;
  } catch {
    devLog(`[offline-sync] replay threw for ${action.type} (${action.id})`);
    return false;
  }
};

const store = getOfflineSyncStore(replayAction);

const notify = (event: OfflineEvent) => {
  switch (event.type) {
    case 'online':
      toast({ title: 'Back online', description: 'Sending the changes that were waiting.' });
      break;
    case 'offline':
      toast({
        title: 'You are offline',
        description: 'Some changes are kept on this device and sent when the connection returns.',
        variant: 'destructive',
      });
      break;
    case 'queued':
      break; // The form that kept it says so, with the patient's name.
    case 'action-too-large':
      toast({
        title: 'Not saved: too large to keep offline',
        description: 'Try again when the connection returns.',
        variant: 'destructive',
      });
      break;
    case 'queue-full':
      toast({
        title: 'Not saved: this device is full',
        description:
          'Too many changes are waiting on it. Write this one down, and connect to send them.',
        variant: 'destructive',
      });
      break;
    case 'synced':
      toast({
        title: 'Waiting changes sent',
        description: event.count === 1 ? '1 change was sent.' : `${event.count} changes were sent.`,
      });
      break;
    case 'action-failed':
      toast({
        title: 'A waiting change was not sent',
        description: `It failed ${MAX_RETRY_ATTEMPTS} times and is still kept on this device. Tell your administrator if it happens again.`,
        variant: 'destructive',
      });
      break;
    case 'persist-error':
      console.error('[offline-sync] encrypted offline storage failed');
      if (store.getSnapshot().pendingActions.length > 0)
        toast({
          title: 'Keep this page open',
          description:
            'This device could not store your changes safely. They are lost if you close the page before they are sent.',
          variant: 'destructive',
        });
      break;
  }
};
store.onEvent(notify);

/** "Vitals for Ravi Kumar": what a waiting change is, for the person who made it. */
export const pendingActionTitle = (action: PendingAction): string => {
  const patient = action.label || `patient ${String(action.data.patient_id ?? 'not known')}`;
  return `${action.table === 'vital_signs' ? 'Vitals' : 'Change'} for ${patient}`;
};

let listed: { actions: PendingAction[]; titles: string[] } = { actions: [], titles: [] };
registerUnsentWork({
  // The same array comes back until the queue changes, as useSyncExternalStore requires.
  list: () => {
    const actions = store.getSnapshot().pendingActions;
    if (actions !== listed.actions)
      listed = {
        actions,
        titles: actions.map(
          (a) => `${pendingActionTitle(a)}, ${format(a.timestamp, 'd MMM, HH:mm')}`
        ),
      };
    return listed.titles;
  },
  send: () => store.sync(),
  subscribe: store.subscribe,
});

export const useOfflineSync = () => {
  const { user } = useAuth();
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const userId = user?.id ?? null;
  const previousUserId = useRef<string | null>(null);

  // Open the encrypted store for the signed-in user; wipe on sign-out.
  useEffect(() => {
    if (userId) {
      store.open(userId).catch(() => notify({ type: 'persist-error', error: null }));
    } else if (previousUserId.current) {
      void store.wipe().catch(() => undefined);
    }
    previousUserId.current = userId;
  }, [userId]);

  const queueAction = useCallback(
    (
      type: 'create' | 'update' | 'delete',
      table: string,
      data: Record<string, unknown>,
      label?: string
    ): boolean => store.queueAction(type, table, data, label) !== null,
    []
  );

  // Legacy API: cache read-side data only while offline (unchanged behaviour).
  const cacheData = useCallback((type: OfflineCacheKind, data: Record<string, unknown>) => {
    if (!store.getSnapshot().isOnline) store.cacheData(type, data);
  }, []);

  const syncData = useCallback(() => store.sync(), []);

  const removePendingAction = useCallback((id: string) => void store.removeAction(id), []);

  const clearPendingActions = useCallback(() => {
    void store.clearPendingActions();
  }, []);

  const cache: OfflineCache = {
    patientData: snapshot.patientData,
    vitals: snapshot.vitals,
    medications: snapshot.medications,
    syncStatus: snapshot.syncStatus,
    pendingActions: snapshot.pendingActions,
  };

  return {
    isOnline: snapshot.isOnline,
    cache,
    queueAction,
    cacheData,
    syncData,
    removePendingAction,
    clearPendingActions,
    pendingActionCount: snapshot.pendingActions.length,
  };
};
