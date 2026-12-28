/** Alerts on the admin dashboard. The activity log refuses updates, so "Acknowledge" adds an entry. */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAutomatedAlerts } from '@/hooks/useAutomatedAlerts';
import { recordingSupabase } from '@/test/nurse/recordingSupabase';

const db = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof recordingSupabase> }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ hospital: { id: 'h1' }, user: { id: 'u-admin' } }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.current.client;
  },
}));

const alert = (id: string) => ({
  id,
  action_type: 'login_failed',
  severity: 'high',
  details: null,
  created_at: '2026-12-28T05:00:00Z',
});
let acknowledged: string[];

beforeEach(() => {
  acknowledged = ['a1'];
  db.current = recordingSupabase((call) => {
    if (call.operation === 'insert') {
      acknowledged.push((call.payload as { entity_id: string }).entity_id);
      return {};
    }
    const isAcknowledgements = call.filters.some(([, , value]) => value === 'alert_acknowledged');
    return {
      data: isAcknowledgements
        ? acknowledged.map((entity_id) => ({ entity_id }))
        : [alert('a1'), alert('a2')],
    };
  });
});

describe('useAutomatedAlerts', () => {
  it('leaves out acknowledged alerts, and acknowledges by adding a valid entry', async () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useAutomatedAlerts(), { wrapper });
    await waitFor(() => expect(result.current.activeAlerts?.map((a) => a.id)).toEqual(['a2']));

    act(() => result.current.acknowledgeAlert({ alertId: 'a2' }));
    await waitFor(() => expect(result.current.activeAlerts).toEqual([]));
    expect(db.current.written('activity_logs')).toMatchObject([
      { action_type: 'alert_acknowledged', entity_id: 'a2', user_id: 'u-admin', hospital_id: 'h1' },
    ]);
    expect(db.current.written('activity_logs', 'update')).toEqual([]);
    expect(db.current.refusedWrites()).toEqual([]);
  });
});
