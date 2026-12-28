/**
 * Saving a prescription on the live schema. It used to send `encryption_metadata`, which
 * `prescription_items` does not have, so the items were always refused after the header
 * was already in: every try left one more empty prescription behind.
 */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { schemaProblems } from '../support/schema';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({
  prescriptions: [] as Record<string, any>[],
  prescription_items: [] as Record<string, any>[],
  itemsError: null as { message: string } | null,
  cancelError: null as { message: string } | null,
  tables: [] as string[],
  writes: [] as { table: string; operation: 'insert' | 'update'; payload: Record<string, any> }[],
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      db.tables.push(table);
      return {
        insert: (payload: Row | Row[]) => {
          const rows = Array.isArray(payload) ? payload : [payload];
          db.writes.push(
            ...rows.map((row) => ({ table, operation: 'insert' as const, payload: row }))
          );
          if (table === 'prescription_items') {
            if (!db.itemsError) db.prescription_items.push(...rows);
            return Promise.resolve({ error: db.itemsError });
          }
          const saved = { id: `rx-${db.prescriptions.length + 1}`, ...rows[0] };
          if (table === 'prescriptions') db.prescriptions.push(saved);
          return { select: () => ({ single: async () => ({ data: saved, error: null }) }) };
        },
        update: (payload: Row) => ({
          eq: (_column: string, id: string) => ({
            select: async () => {
              db.writes.push({ table, operation: 'update', payload });
              if (db.cancelError) return { data: null, error: db.cancelError };
              const row = db.prescriptions.find((one) => one.id === id);
              Object.assign(row ?? {}, payload);
              return { data: row ? [{ id }] : [], error: null };
            },
          }),
        }),
      };
    },
  },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    hospital: { id: 'hosp-1' },
    user: { id: 'user-1' },
    profile: { id: 'profile-1', user_id: 'user-1' },
    primaryRole: 'doctor',
  }),
}));
const triggerWorkflow = vi.hoisted(() => vi.fn(async () => ({ told: 1 })));
vi.mock('@/hooks/useWorkflowOrchestrator', () => ({
  useWorkflowOrchestrator: () => ({ triggerWorkflow }),
  WORKFLOW_EVENT_TYPES: { PRESCRIPTION_CREATED: 'prescription.created' },
}));
vi.mock('@/hooks/useAudit', () => ({ useAudit: () => ({ logActivity: vi.fn() }) }));
vi.mock('@/hooks/useClinicalMetrics', () => ({
  useClinicalMetrics: () => ({
    recordOperation: (_about: unknown, run: () => unknown) => run(),
    recordCustomEvent: vi.fn(),
  }),
}));
const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
}));
vi.mock('sonner', () => ({ toast }));

import { useCreatePrescription } from '@/lib/hooks/pharmacy';

const order = {
  patientId: 'patient-1',
  consultationId: 'visit-1',
  notes: 'After food',
  items: [
    {
      medication_name: 'Amoxicillin 500 mg',
      medication_id: 'med-1',
      dosage: '1 capsule',
      frequency: 'Three times a day',
      duration: '5 days',
      quantity: 15,
      instructions: 'After food',
    },
    {
      medication_name: 'Paracetamol 500 mg',
      dosage: '1 tablet',
      frequency: 'When needed',
      duration: '3 days',
    },
  ],
  safety: { allergy_alerts: [], drug_interactions: [], verification_required: false },
};

function setup() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useCreatePrescription(), { wrapper });
  return (input = order) => act(async () => void (await result.current.mutateAsync(input)));
}

beforeEach(() => {
  Object.assign(db, {
    prescriptions: [],
    prescription_items: [],
    itemsError: null,
    cancelError: null,
    tables: [],
    writes: [],
  });
  vi.clearAllMocks();
});

describe('useCreatePrescription on the live schema', () => {
  it('sends only what the live tables accept', async () => {
    await setup()();

    expect(db.writes.flatMap((w) => schemaProblems(w.table, w.payload, w.operation))).toEqual([]);
    expect(new Set(db.tables)).toEqual(new Set(['prescriptions', 'prescription_items']));
    expect(db.prescription_items[0]).toMatchObject({
      hospital_id: 'hosp-1',
      prescription_id: 'rx-1',
      medication_id: 'med-1',
      quantity: 15,
    });
    expect(db.prescription_items[1]).toMatchObject({ medication_id: null, quantity: null });
  });

  it('closes the empty prescription when its medicines are refused, and does not report success', async () => {
    db.itemsError = { message: 'connection lost' };
    await expect(setup()()).rejects.toThrow('connection lost');

    expect(db.prescriptions).toHaveLength(1);
    expect(db.prescriptions[0].status).toBe('cancelled');
    expect(db.writes.flatMap((w) => schemaProblems(w.table, w.payload, w.operation))).toEqual([]);
    expect(toast.success).not.toHaveBeenCalled();
    expect(triggerWorkflow).not.toHaveBeenCalled();
  });

  it('leaves one open prescription after a retry', async () => {
    const send = setup();
    db.itemsError = { message: 'connection lost' };
    await expect(send()).rejects.toThrow();
    db.itemsError = null;
    await send();

    const open = db.prescriptions.filter((one) => one.status === 'pending');
    expect(open.map((one) => one.id)).toEqual(['rx-2']);
    expect(db.prescription_items.map((one) => one.prescription_id)).toEqual(['rx-2', 'rx-2']);
  });

  it('names the empty prescription when it could not be closed either', async () => {
    db.itemsError = { message: 'connection lost' };
    db.cancelError = { message: 'still no connection' };

    await expect(setup()()).rejects.toThrow(/empty prescription may be left behind.*rx-1/i);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('refuses a prescription without medicines before anything is written', async () => {
    await expect(setup()({ ...order, items: [] })).rejects.toThrow('Add at least one medicine');
    expect(db.writes).toEqual([]);
  });
});
