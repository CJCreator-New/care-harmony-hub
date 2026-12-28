import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useCreateRefillRequest, useUpdateRefillRequest } from '@/hooks/useRefillRequests';
import { db, refusedWrites, resetDb, row } from './pharmacyDb';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('./pharmacyDb')).supabase,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ profile: { id: 'profile-1', user_id: 'user-1', hospital_id: 'h-1' } }),
}));

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe('refill requests', () => {
  beforeEach(() =>
    resetDb({
      patients: [{ id: 'patient-1', user_id: 'user-1', hospital_id: 'h-1' }],
      prescription_refill_requests: [
        { id: 'waiting', status: 'pending' },
        { id: 'denied', status: 'denied' },
      ],
    })
  );

  it('is saved once: a second answer changes nothing and says so', async () => {
    const { result } = renderHook(() => useUpdateRefillRequest(), { wrapper });
    await act(() => result.current.mutateAsync({ id: 'waiting', status: 'approved' }));
    expect(row('prescription_refill_requests', 'waiting').status).toBe('approved');

    await act(async () => {
      await expect(
        result.current.mutateAsync({ id: 'denied', status: 'approved' })
      ).rejects.toThrow('Nothing was changed');
    });
    expect(row('prescription_refill_requests', 'denied').status).toBe('denied');
    expect(refusedWrites()).toEqual([]);
  });

  it('is asked for in the columns that the database has', async () => {
    const { result } = renderHook(() => useCreateRefillRequest(), { wrapper });
    await act(() => result.current.mutateAsync({ prescription_id: 'rx-1', reason: ' Two left ' }));
    expect(db.writes[0].payload).toMatchObject({ patient_id: 'patient-1', reason: 'Two left' });
    expect(refusedWrites()).toEqual([]);
  });
});
