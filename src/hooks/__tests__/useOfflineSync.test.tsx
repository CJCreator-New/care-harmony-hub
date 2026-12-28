/**
 * SECF-06: the offline-sync hook must not write PHI to web storage.
 * The store is backed by the in-memory adapter (jsdom has no IndexedDB).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

const auth = vi.hoisted(() => ({ user: { id: 'nurse-1' } as { id: string } | null }));
const shared = vi.hoisted(() => ({ adapter: null as unknown, executor: null as unknown }));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: auth.user }),
}));

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn(), useToast: () => ({ toast: vi.fn() }) }));

const PATIENT = '11111111-1111-4111-8111-111111111111';

// Reconnect performs a real replay against this stand-in, which records what was sent.
const db = vi.hoisted(() => ({ fake: null as unknown }));
vi.mock('@/integrations/supabase/client', async () => {
  const { recordingSupabase } = await import('@/test/nurse/recordingSupabase');
  const fake = recordingSupabase();
  db.fake = fake;
  return { supabase: fake.client };
});
type Fake = ReturnType<typeof import('@/test/nurse/recordingSupabase').recordingSupabase>;
const backend = () => db.fake as Fake;

vi.mock('@/modules/offline-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/modules/offline-store')>();
  return {
    ...actual,
    getOfflineSyncStore: (executor: import('@/modules/offline-store').ActionExecutor) => {
      const adapter = actual.createMemoryOfflineAdapter();
      const spy = vi.fn(executor);
      shared.adapter = adapter;
      shared.executor = spy;
      const store = actual.createOfflineSyncStore({
        adapter,
        executor: spy,
        legacyStorage: window.localStorage,
        initialOnline: false,
      });
      store.attachNetworkListeners(window);
      return store;
    },
  };
});

import { useOfflineSync } from '@/hooks/useOfflineSync';

const PHI_FIELD_NAMES = [
  'patient_id',
  'systolic_bp',
  'blood_pressure_systolic',
  'chief_complaint',
  'clinical_notes',
  'first_name',
];

describe('useOfflineSync (SECF-06)', () => {
  beforeEach(() => {
    auth.user = { id: 'nurse-1' };
  });

  it('queues offline, replays online, shares state across instances and keeps PHI out of web storage', async () => {
    window.localStorage.setItem(
      'care-harmony-offline-cache',
      JSON.stringify({
        pendingActions: [
          {
            type: 'create',
            table: 'vitals',
            data: { patient_id: 'mrn-7', systolic_bp: 0, heart_rate: 91, spo2: 0 },
            timestamp: 1,
          },
        ],
      })
    );

    backend().setReply((call) =>
      call.table === 'patients' ? { data: [{ id: PATIENT }] } : undefined
    );

    const a = renderHook(() => useOfflineSync());
    const b = renderHook(() => useOfflineSync());
    await waitFor(() => expect(a.result.current.pendingActionCount).toBe(1)); // migrated legacy action
    expect(window.localStorage.getItem('care-harmony-offline-cache')).toBeNull();

    act(() => {
      a.result.current.queueAction('create', 'vital_signs', {
        patient_id: PATIENT,
        blood_pressure_systolic: 120,
        notes: 'headache',
      });
      a.result.current.queueAction('update', 'consultations', { id: 'c1', clinical_notes: 'x' });
    });
    expect(a.result.current.pendingActionCount).toBe(3);
    expect(b.result.current.pendingActionCount).toBe(3); // one shared store

    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)!;
      const value = `${key}=${window.localStorage.getItem(key)}`;
      for (const field of PHI_FIELD_NAMES) expect(value).not.toContain(field);
    }
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i)!;
      const value = `${key}=${window.sessionStorage.getItem(key)}`;
      for (const field of PHI_FIELD_NAMES) expect(value).not.toContain(field);
    }

    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(b.result.current.pendingActionCount).toBe(0));
    expect(shared.executor).toHaveBeenCalledTimes(3);
    expect(a.result.current.isOnline).toBe(true);
    expect(a.result.current.cache.syncStatus).toBe('synced');

    // The entry from an old version: found by MRN, live columns, and no 0 for "not measured".
    const [old, current] = backend().written('vital_signs');
    expect(old).toMatchObject({
      patient_id: PATIENT,
      heart_rate: 91,
      blood_pressure_systolic: null,
      oxygen_saturation: null,
    });
    expect(current).toMatchObject({ patient_id: PATIENT, blood_pressure_systolic: 120 });
    expect(backend().refusedWrites()).toEqual([]);
  });

  it('keeps a reading whose patient cannot be found, and does not save one twice', async () => {
    backend().setReply(() => ({ data: [] }));
    const { result } = renderHook(() => useOfflineSync());
    act(() => {
      result.current.queueAction('create', 'vital_signs', { patient_id: 'typo', heart_rate: 80 });
    });
    await waitFor(() => expect(result.current.cache.syncStatus).toBe('error'));
    expect(result.current.pendingActionCount).toBe(1);
    act(() => result.current.removePendingAction(result.current.cache.pendingActions[0].id));
    expect(result.current.pendingActionCount).toBe(0);

    // The first attempt arrived but its answer was lost, so the server reports a duplicate.
    backend().setReply(() => ({ error: { code: '23505', message: 'duplicate key' } }));
    act(() => {
      result.current.queueAction('create', 'vital_signs', { patient_id: PATIENT, heart_rate: 80 });
    });
    await waitFor(() => expect(result.current.pendingActionCount).toBe(0));
  });

  it('keeps the time of the reading, with or without the device-time column', async () => {
    const taken = '2026-12-28T03:00:00.000Z';
    backend().calls.length = 0;
    backend().setReply((call) =>
      'client_recorded_at' in (call.payload as object)
        ? {
            error: {
              code: 'PGRST204',
              message: "Could not find the 'client_recorded_at' column of 'vital_signs'",
            },
          }
        : undefined
    );
    const { result } = renderHook(() => useOfflineSync());
    act(() => {
      result.current.queueAction('create', 'vital_signs', {
        patient_id: PATIENT,
        heart_rate: 80,
        client_recorded_at: taken,
      });
    });
    await waitFor(() => expect(result.current.pendingActionCount).toBe(0));
    const sent = backend().written('vital_signs').at(-1);
    expect(sent).toMatchObject({ heart_rate: 80, recorded_at: taken });
    expect(sent).not.toHaveProperty('client_recorded_at');
  });

  it('wipes the encrypted store when the user signs out', async () => {
    const { result, rerender } = renderHook(() => useOfflineSync());
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    act(() => {
      result.current.queueAction('create', 'vital_signs', { patient_id: 'pt-1' });
    });
    await waitFor(() =>
      expect(
        (shared.adapter as { peek(): { records: unknown[] } }).peek().records.length
      ).toBeGreaterThan(0)
    );

    auth.user = null;
    rerender();
    await waitFor(() => expect(result.current.pendingActionCount).toBe(0));
    await waitFor(() =>
      expect((shared.adapter as { peek(): unknown }).peek()).toEqual({
        key: undefined,
        records: [],
      })
    );
  });
});
