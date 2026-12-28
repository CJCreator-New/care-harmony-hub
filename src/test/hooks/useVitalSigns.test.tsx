import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { recordingSupabase } from '../nurse/recordingSupabase';

const db = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({
  get supabase() {
    return db.client;
  },
}));

import { useLatestVitals, usePatientVitalSigns } from '@/hooks/useVitalSigns';

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

const vitals = { id: 'v-1', patient_id: 'p-1', heart_rate: 72 };
let fake: ReturnType<typeof recordingSupabase>;

beforeEach(() => {
  fake = recordingSupabase();
  db.client = fake.client;
});

describe('usePatientVitalSigns', () => {
  it('is disabled when no patientId', () => {
    const { result } = renderHook(() => usePatientVitalSigns(''), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('reads one patient, newest first', async () => {
    fake.setReply(() => ({ data: [vitals] }));
    const { result } = renderHook(() => usePatientVitalSigns('p-1'), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual([vitals]));
    expect(fake.calls[0].filters).toEqual(
      expect.arrayContaining([
        ['eq', 'patient_id', 'p-1'],
        ['order', 'recorded_at', { ascending: false }],
      ])
    );
  });

  it('reports a failed read', async () => {
    fake.setReply(() => ({ error: { message: 'DB error' } }));
    const { result } = renderHook(() => usePatientVitalSigns('p-1'), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe('useLatestVitals', () => {
  it('returns null when none are recorded', async () => {
    const { result } = renderHook(() => useLatestVitals('p-1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it('returns the newest record', async () => {
    fake.setReply(() => ({ data: vitals }));
    const { result } = renderHook(() => useLatestVitals('p-1'), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(vitals));
  });
});
