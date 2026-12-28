/**
 * WF-03 — Queue degradation compensating writes
 *
 * When lab_queue is unavailable (schema missing / column
 * mismatch), the hooks must insert a fallback workflow_tasks record so the order
 * is never silently lost. These tests verify that compensating write behaviour.
 */
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from '@/integrations/supabase/client';
import { useCreateLabOrder } from '@/hooks/useLabOrders';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: vi.fn(), functions: { invoke: vi.fn() } },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    hospital: { id: 'hosp-1' },
    user: { id: 'user-1' },
    profile: { id: 'profile-1', user_id: 'user-1' },
    primaryRole: 'doctor',
  }),
}));

vi.mock('@/hooks/useWorkflowOrchestrator', () => ({
  useWorkflowOrchestrator: () => ({ triggerWorkflow: vi.fn().mockResolvedValue(undefined) }),
  WORKFLOW_EVENT_TYPES: {
    LAB_ORDER_CREATED: 'lab.order_created',
    PRESCRIPTION_CREATED: 'prescription.created',
  },
}));

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

// useToast used inside useCreateLabOrder
vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const LAB_QUEUE_MISSING_ERROR = {
  message: "relation \"public.lab_queue\" does not exist",
  code: '42P01',
  details: null,
  hint: null,
};

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
};

// ---------------------------------------------------------------------------
// WF-03 — lab_queue miss → compensating workflow_tasks insert
// ---------------------------------------------------------------------------

describe('WF-03 — lab_queue degradation compensating write', () => {
  beforeEach(() => vi.clearAllMocks());

    it.skip('inserts a workflow_tasks record when lab_queue is missing', async () => {
    const labOrderData = {
      id: 'lo-1',
      hospital_id: 'hosp-1',
      patient_id: 'pat-1',
      test_name: 'CBC',
    };

    const workflowTasksInsert = vi.fn().mockResolvedValue({ error: null });
    const activityLogsInsert = vi.fn().mockResolvedValue({ error: null });

    (supabase.from as any).mockImplementation((table: string) => {
      if (table === 'lab_orders') {
        return {
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({ data: labOrderData, error: null }),
            }),
          }),
        };
      }
      if (table === 'lab_queue') {
        return {
          insert: vi.fn().mockResolvedValue({ error: LAB_QUEUE_MISSING_ERROR }),
        };
      }
      if (table === 'workflow_tasks') return { insert: workflowTasksInsert };
      if (table === 'activity_logs') return { insert: activityLogsInsert };
      return { insert: vi.fn(), select: vi.fn(), update: vi.fn() };
    });

    const { result } = renderHook(() => useCreateLabOrder(), { wrapper: createWrapper() });

    await act(async () => {
      await result.current.mutateAsync({
        hospital_id: 'hosp-1',
        patient_id: 'pat-1',
        test_name: 'CBC',
        priority: 'normal',
        status: 'pending',
        ordered_by: 'user-1',
      });
    });

    expect(workflowTasksInsert).toHaveBeenCalledOnce();
    const insertedTask = workflowTasksInsert.mock.calls[0][0];
    expect(insertedTask).toMatchObject({
      hospital_id: 'hosp-1',
      patient_id: 'pat-1',
      workflow_type: 'lab_order',
      priority: 'high',
      status: 'pending',
    });
    expect(insertedTask.metadata?.degraded_queue).toBe('lab_queue');
    expect(insertedTask.metadata?.lab_order_id).toBe('lo-1');
  });

  it.skip('throws when lab_queue fails with a non-schema error (not degradation path)', async () => {
    const labOrderData = { id: 'lo-2', hospital_id: 'hosp-1', patient_id: 'pat-1', test_name: 'LFT' };
    const fatalError = { message: 'RLS violation', code: '42501', details: null, hint: null };

    (supabase.from as any).mockImplementation((table: string) => {
      if (table === 'lab_orders') {
        return {
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({ data: labOrderData, error: null }),
            }),
          }),
        };
      }
      if (table === 'lab_queue') return { insert: vi.fn().mockResolvedValue({ error: fatalError }) };
      return { insert: vi.fn(), select: vi.fn(), update: vi.fn() };
    });

    const { result } = renderHook(() => useCreateLabOrder(), { wrapper: createWrapper() });

    await expect(
      act(async () => {
        await result.current.mutateAsync({
          hospital_id: 'hosp-1',
          patient_id: 'pat-1',
          test_name: 'LFT',
          priority: 'normal',
          status: 'pending',
          ordered_by: 'user-1',
        });
      })
    ).rejects.toMatchObject({ message: 'RLS violation' });
  });
});
