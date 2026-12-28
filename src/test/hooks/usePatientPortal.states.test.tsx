import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePatientAppointments } from '@/lib/hooks/patients/usePatientPortal';
import { resolvePatientIdByAuthUserId } from '@/services/identityResolver';

const rows = [{ id: 'visit-1' }];

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/services/identityResolver', () => ({ resolvePatientIdByAuthUserId: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => {
  const query: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'order']) query[method] = () => query;
  query.then = (resolve: (value: unknown) => void) => resolve({ data: rows, error: null });
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'user-1' } } } }) },
      from: () => query,
    },
  };
});

const lookup = vi.mocked(resolvePatientIdByAuthUserId);

describe('usePatientAppointments states', () => {
  beforeEach(() => lookup.mockReset());

  it('is loading, not empty, until the patient record lookup returns', async () => {
    let finishLookup: (id: string) => void = () => {};
    lookup.mockReturnValue(new Promise((resolve) => (finishLookup = resolve)));
    const { result } = renderHook(() => usePatientAppointments());

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(lookup).toHaveBeenCalled());
    expect(result.current.loading).toBe(true);

    await act(async () => finishLookup('patient-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.appointments).toEqual(rows);
  });

  it('reports an error when the lookup throws, and a retry that succeeds clears it', async () => {
    lookup.mockRejectedValueOnce(new Error('network down')).mockResolvedValueOnce('patient-1');
    const { result } = renderHook(() => usePatientAppointments());

    await waitFor(() => expect(result.current.error).toBe('network down'));
    expect(result.current.loading).toBe(false);

    await act(() => result.current.refetch());
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(result.current.appointments).toEqual(rows);
  });

  it('stops loading with an error when there is no patient record', async () => {
    lookup.mockResolvedValue(null);
    const { result } = renderHook(() => usePatientAppointments());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe('Failed to find patient record');
  });
});
