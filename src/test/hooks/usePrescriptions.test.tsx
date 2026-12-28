import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  useApprovePrescription,
  useAskPrescriber,
  useCancelEmptyPrescriptions,
  useCreatePrescription,
  useDispensePrescription,
  usePrescriptions,
  usePrescriptionStats,
} from '@/lib/hooks/pharmacy';
import { db, refusedWrites, resetDb, row } from '../../../tests/unit/pharmacyDb';
import { createMockAuthContext } from '../mocks/auth';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('../../../tests/unit/pharmacyDb')).supabase,
}));
const { mockUseAuth, triggerWorkflow, logActivity } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  triggerWorkflow: vi.fn(),
  logActivity: vi.fn(),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: mockUseAuth }));
vi.mock('@/hooks/useAudit', () => ({ useAudit: () => ({ logActivity }) }));
vi.mock('@/hooks/useWorkflowOrchestrator', () => ({
  useWorkflowOrchestrator: () => ({ triggerWorkflow }),
  WORKFLOW_EVENT_TYPES: { PRESCRIPTION_CLARIFICATION_REQUESTED: 'asked' },
}));

const wrapper = ({ children }: { children: React.ReactNode }) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};
const signIn = (role: string | null, more = {}) =>
  mockUseAuth.mockReturnValue(
    createMockAuthContext({ primaryRole: role, roles: role ? [role] : [], ...more } as never)
  );
const hospitalId = createMockAuthContext().hospital!.id;

const prescription = (id: string, status: string, more: Record<string, unknown> = {}) => ({
  id,
  hospital_id: hospitalId,
  patient_id: 'patient-1',
  prescribed_by: 'doctor-1',
  status,
  version: 2,
  notes: 'After food',
  allergy_alerts: [{ code: 'A' }],
  drug_interactions: [],
  dispensed_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  items: [
    { id: `${id}-1`, medication_name: 'Amoxicillin', quantity: 10, created_at: '2026-01-01' },
  ],
  ...more,
});

beforeEach(() => {
  vi.clearAllMocks();
  triggerWorkflow.mockResolvedValue({ told: 1 });
  signIn('pharmacist');
  resetDb({
    prescriptions: [
      prescription('rx-1', 'pending'),
      prescription('rx-asked', 'pending_clarification'),
      prescription('rx-done', 'dispensed'),
      prescription('rx-empty', 'pending', { items: [] }),
    ],
    prescription_items: [],
  });
});

describe('usePrescriptions', () => {
  it('returns open work, and keeps a prescription without medicines out of it', async () => {
    const { result } = renderHook(() => usePrescriptions(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.rows.map(({ id }) => id)).toEqual(['rx-1', 'rx-asked']);
    expect(result.current.data?.empty.map(({ id }) => id)).toEqual(['rx-empty']);
  });

  it('shows a failed read as an error', async () => {
    db.before = () => ({ message: 'DB error' });
    const { result } = renderHook(() => usePrescriptions(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe('usePrescriptionStats', () => {
  it('counts only prescriptions with medicines', async () => {
    const { result } = renderHook(() => usePrescriptionStats(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ toCheck: 1, toDispense: 0, dispensedToday: 0 });
  });

  it('is an error when one count fails, never a zero', async () => {
    db.before = ({ nth }) => (nth === 2 ? { message: 'DB error' } : undefined);
    const { result } = renderHook(() => usePrescriptionStats(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe('useApprovePrescription', () => {
  const approve = async (id = 'rx-1', seenVersion = 2) => {
    const { result } = renderHook(() => useApprovePrescription(), { wrapper });
    return act(() =>
      result.current.mutateAsync({
        prescriptionId: id,
        seenVersion,
        notes: 'Checked with the ward',
        safety: { allergy_alerts: [{ code: 'B' }], drug_interactions: [] },
      })
    );
  };

  it('keeps the doctor’s note and findings, and adds the pharmacist’s', async () => {
    await approve();
    const saved = row('prescriptions', 'rx-1');
    expect(saved).toMatchObject({
      status: 'verified',
      version: 3,
      allergy_alerts: [{ code: 'A' }, { code: 'B' }],
    });
    expect(saved.notes).toMatch(/^After food\n\[Pharmacist, .*\] Checked with the ward$/);
    expect(refusedWrites()).toEqual([]);
  });

  it('refuses a prescription that is not waiting, or that changed after it was read', async () => {
    await expect(approve('rx-asked')).rejects.toThrow('waiting for an answer');
    await expect(approve('rx-1', 1)).rejects.toThrow('Someone else changed');
    expect(db.writes).toEqual([]);
  });

  it('reports an update that the access rules refused: it returns no row and no error', async () => {
    db.before = ({ table, operation }) => {
      if (table === 'prescriptions' && operation === 'update')
        row('prescriptions', 'rx-1').version = 9;
    };
    await expect(approve()).rejects.toThrow('Nothing was changed');
  });

  it.each([
    ['a doctor', () => signIn('doctor')],
    ['a person without a hospital', () => signIn('pharmacist', { hospital: null })],
  ])('refuses %s', async (_who, setUp) => {
    setUp();
    await expect(approve()).rejects.toThrow('Nothing was changed');
    expect(db.writes).toEqual([]);
  });
});

describe('useAskPrescriber', () => {
  const ask = async (question: string) => {
    const { result } = renderHook(() => useAskPrescriber(), { wrapper });
    return act(() =>
      result.current.mutateAsync({
        prescription: row('prescriptions', 'rx-1') as never,
        question,
      })
    );
  };

  it('adds the question to the notes, holds the prescription and tells the doctor by name', async () => {
    const { told } = await ask('Is 500 mg right?');
    expect(told).toBe(1);
    const saved = row('prescriptions', 'rx-1');
    expect(saved.status).toBe('pending_clarification');
    expect(saved.notes).toMatch(/^After food\n\[Pharmacist, .*\] Is 500 mg right\?$/);
    expect(triggerWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: 'patient-1',
        data: expect.objectContaining({ prescriberId: 'doctor-1', prescriptionId: 'rx-1' }),
      })
    );
    expect(refusedWrites()).toEqual([]);
  });

  it('tells nobody when the question was not saved', async () => {
    db.before = ({ operation }) =>
      operation === 'update' ? { message: 'permission denied' } : undefined;
    await expect(ask('Is this right?')).rejects.toThrow('not saved');
    expect(triggerWorkflow).not.toHaveBeenCalled();
  });
});

describe('useDispensePrescription', () => {
  it('is for pharmacists only', async () => {
    signIn('doctor');
    const { result } = renderHook(() => useDispensePrescription(), { wrapper });
    await expect(
      act(() =>
        result.current.mutateAsync({ prescriptionId: 'rx-1', seenVersion: 2, lines: [] })
      )
    ).rejects.toThrow('Only a pharmacist');
    expect(db.writes).toEqual([]);
  });
});

describe('useCancelEmptyPrescriptions', () => {
  it('cancels the empty one, and leaves one that got its medicines meanwhile', async () => {
    db.tables.prescription_items = [{ id: 'i', prescription_id: 'rx-1' }];
    const { result } = renderHook(() => useCancelEmptyPrescriptions(), { wrapper });
    await act(() => result.current.mutateAsync(['rx-1', 'rx-empty']));
    expect(row('prescriptions', 'rx-empty').status).toBe('cancelled');
    expect(row('prescriptions', 'rx-1').status).toBe('pending');
    expect(refusedWrites()).toEqual([]);
  });
});

describe('useCreatePrescription', () => {
  it('throws when no hospital/profile context', async () => {
    signIn('doctor', { hospital: null, profile: null });
    const { result } = renderHook(() => useCreatePrescription(), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync({ patientId: 'p-1', items: [] })).rejects.toThrow();
    });
  });
});
