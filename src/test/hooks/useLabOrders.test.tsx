/** Every step of a lab order. Each write is checked against the live columns of `lab_orders`. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { labResults, needsReadBack, orderNoteOf } from '@/components/lab/labOrder';
import {
  OrderNotChangedError,
  useCollectSample,
  useCreateLabOrder,
  useLabOrderStats,
  useLabWorklist,
  useRecordReadBack,
  useRejectSample,
  useSaveLabResult,
  type LabOrderWithPatient,
} from '@/hooks/useLabOrders';
import { createMockAuthContext } from '@/test/mocks/auth';
import { schemaProblems } from '../../../tests/support/schema';

const db = await vi.hoisted(async () =>
  (await import('@/test/frontdesk/recordingSupabase')).recordingSupabase()
);
const triggerWorkflow = vi.hoisted(() => vi.fn());
/** The `critical-lab-check` function on the server. */
const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { ...db.client, functions: { invoke } },
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () =>
    createMockAuthContext({ primaryRole: 'lab_technician', roles: ['lab_technician'] }),
}));
vi.mock('@/hooks/useWorkflowOrchestrator', async (original) => ({
  ...(await original<typeof import('@/hooks/useWorkflowOrchestrator')>()),
  useWorkflowOrchestrator: () => ({ triggerWorkflow }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

const DOCTOR = {
  id: 'doctor-profile',
  user_id: 'doctor-user',
  first_name: 'Asha',
  last_name: 'Rao',
};
const row = {
  id: 'order-1',
  hospital_id: 'test-hospital-id',
  patient_id: 'patient-1',
  ordered_by: DOCTOR.id,
  test_name: 'Potassium',
  test_category: null,
  status: 'pending',
  priority: 'normal',
  is_critical: false,
  critical_notified_at: null,
  result_notes: 'On spironolactone',
  created_at: '2026-03-17T08:00:00Z',
  updated_at: '2026-03-17T08:00:00Z',
  completed_at: null,
  results: { fromTheVisit: true },
  patient: { id: 'patient-1', first_name: 'Ravi', last_name: 'Kumar', mrn: 'MRN-1' },
} as unknown as LabOrderWithPatient;

let stored: LabOrderWithPatient;
const at = (status: string, more: object = {}) => (stored = { ...row, status, ...more });
const updates = () => db.find('lab_orders', 'update').map(({ payload }) => payload!);
const run = async <Input, Output>(
  hook: () => { mutateAsync: (input: Input) => Promise<Output> },
  input: Input
) => {
  const { result } = renderHook(hook, { wrapper });
  return act(() => result.current.mutateAsync(input));
};

beforeEach(() => {
  db.reset();
  at('pending');
  triggerWorkflow.mockReset().mockResolvedValue({ told: 1 });
  invoke.mockReset().mockResolvedValue({ data: null, error: new Error('no answer') });
  db.respond(({ table, operation, payload }) => {
    if (table === 'profiles') return { data: [DOCTOR] };
    if (table !== 'lab_orders') return undefined;
    if (operation === 'update') stored = { ...stored, ...payload } as LabOrderWithPatient;
    return { data: stored };
  });
});

describe('collecting a sample', () => {
  const sample = {
    specimenType: 'Arterial blood',
    containerType: 'Blood gas syringe (heparinised)',
    barcode: 'ACC-1',
    collectionSite: '',
  };

  it('moves the order on and keeps what the visit wrote', async () => {
    await run(useCollectSample, { order: row, sample });
    const [payload] = updates();
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(payload).toMatchObject({
      status: 'sample_collected',
      collected_by: 'test-profile-id',
      specimen_type: 'Arterial blood',
      results: { fromTheVisit: true, accession: { barcode: 'ACC-1', collectionSite: null } },
    });
  });

  it('says that nothing was saved when the database changes no row', async () => {
    db.respond(({ operation }) => ({ data: operation === 'update' ? null : row }));
    const { result } = renderHook(() => useCollectSample(), { wrapper });
    await act(() =>
      expect(result.current.mutateAsync({ order: row, sample })).rejects.toThrow(
        OrderNotChangedError
      )
    );
  });
});

describe('rejecting a sample', () => {
  const rejection = { reasonCode: 'clotted_specimen', reasonLabel: 'Clotted', note: 'Two clots' };

  it('puts the order back to be collected, with the reason, in one write', async () => {
    at('sample_collected', { results: { fromTheVisit: true, accession: { barcode: 'ACC-1' } } });
    const outcome = await run(useRejectSample, {
      order: stored,
      rejection: { ...rejection, redraw: 'urgent' as const },
    });
    const [payload, ...more] = updates();
    expect(more).toEqual([]);
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(payload).toMatchObject({
      status: 'pending',
      priority: 'urgent',
      collected_at: null,
      collection_notes: 'Sample rejected: Clotted. Two clots',
    });
    expect(labResults(stored).accession).toBeUndefined();
    expect(labResults(stored).rejections).toMatchObject([{ barcode: 'ACC-1', redraw: true }]);
    expect(orderNoteOf(stored)).toBe('On spironolactone');

    expect(triggerWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'lab.sample_rejected' })
    );
    const [notice] = db.find('notifications', 'insert');
    expect(schemaProblems('notifications', notice.payload!)).toEqual([]);
    expect(notice.payload).toMatchObject({ recipient_id: DOCTOR.user_id });
    expect(outcome).toMatchObject({ nursesTold: 1, doctorTold: true });
  });

  it('cancels the order when no new sample is wanted, and tells only the doctor', async () => {
    at('in_progress');
    const outcome = await run(useRejectSample, {
      order: stored,
      rejection: { ...rejection, redraw: null },
    });
    const [payload] = updates();
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(payload).toMatchObject({
      status: 'cancelled',
      result_notes: 'Sample rejected: Clotted. Two clots',
    });
    expect(triggerWorkflow).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ nursesTold: 0, doctorTold: true });
  });

  it('does not say that the doctor was told when the notice was refused', async () => {
    at('sample_collected');
    db.respond(({ table }) => {
      if (table === 'notifications') return { error: { message: 'refused' } };
      return { data: table === 'profiles' ? [DOCTOR] : stored };
    });
    triggerWorkflow.mockResolvedValue({ told: 0 });
    const outcome = await run(useRejectSample, {
      order: stored,
      rejection: { ...rejection, redraw: 'normal' as const },
    });
    expect(outcome).toMatchObject({ nursesTold: 0, doctorTold: false });
  });
});

describe('entering a result', () => {
  it('saves an ordinary result in one step from a collected sample', async () => {
    at('sample_collected');
    const outcome = await run(useSaveLabResult, {
      order: stored,
      result: { rawValues: { k: '4.1' }, report: ' Potassium 4.1 ', isCritical: false },
    });
    const [payload] = updates();
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(payload).toMatchObject({
      status: 'completed',
      result_notes: 'Potassium 4.1',
      is_critical: false,
      results: { fromTheVisit: true, rawValues: { k: '4.1' }, orderNote: 'On spironolactone' },
    });
    expect(outcome.isCritical).toBe(false);
    expect(triggerWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'lab.results_ready' })
    );
  });

  it('asks for a read-back after a critical result, and is honest about who was told', async () => {
    at('in_progress');
    invoke.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    triggerWorkflow.mockResolvedValue({ told: 0 });
    const outcome = await run(useSaveLabResult, {
      order: stored,
      result: {
        rawValues: { k: '7.2' },
        report: 'Potassium 7.2',
        isCritical: true,
        criticalSummary: 'Potassium 7.2',
      },
    });
    for (const payload of updates())
      expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(updates()[0]).toMatchObject({ is_critical: true, critical_notified: false });
    expect(outcome).toMatchObject({
      isCritical: true,
      doctorTold: false,
      check: { kind: 'error' },
    });
    expect(needsReadBack(outcome.order)).toBe(true);
    expect(triggerWorkflow).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'lab.critical_alert' })
    );
  });
});

describe('recording a read-back', () => {
  const readBack = {
    clinicianName: 'Dr Asha Rao',
    clinicianRole: 'Doctor',
    communicationChannel: 'Phone',
    notes: null,
  };

  it('closes the critical result and stops the automatic messages', async () => {
    at('completed', { is_critical: true });
    invoke.mockResolvedValueOnce({ data: { success: true, acknowledged: true } });
    const outcome = await run(useRecordReadBack, { order: stored, readBack });
    const [payload] = updates();
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(needsReadBack(stored)).toBe(false);
    expect(labResults(stored).acknowledgment).toMatchObject({ clinicianName: 'Dr Asha Rao' });
    expect(invoke).toHaveBeenLastCalledWith('critical-lab-check', {
      body: expect.objectContaining({ action: 'acknowledge', lab_order_id: 'order-1' }),
    });
    expect(outcome.kind).toBe('acknowledged');
  });

  it('says so when the automatic messages could not be stopped', async () => {
    at('completed', { is_critical: true });
    invoke.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    expect((await run(useRecordReadBack, { order: stored, readBack })).kind).toBe('error');
  });
});

describe('ordering a test', () => {
  it.each([
    ['CBC', null],
    ['BT/CT', null],
    ['CT head', 'Radiology'],
    ['Chest X-ray', 'Radiology'],
  ])('%s goes to the right department', async (test_name, test_category) => {
    await run(useCreateLabOrder, {
      hospital_id: 'test-hospital-id',
      patient_id: 'patient-1',
      ordered_by: DOCTOR.id,
      test_name,
    });
    const [{ payload }] = db.find('lab_orders', 'insert');
    const [written] = [payload].flat();
    expect(schemaProblems('lab_orders', written!)).toEqual([]);
    expect(written).toMatchObject({ test_category });
  });
});

describe('the lists', () => {
  it('finds orders by the name of the patient', async () => {
    db.respond(({ table }) =>
      table === 'patients' ? { data: [{ id: 'patient-1' }] } : { data: [] }
    );
    const { result } = renderHook(() => useLabWorklist('ravi kumar'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(JSON.stringify(db.find('lab_orders', 'select'))).toContain('patient_id.in.(patient-1)');
  });

  it('puts a critical result nobody has read back first, then the urgent and the oldest', async () => {
    const list = [
      { ...row, id: 'new', created_at: '2026-03-17T09:00:00Z' },
      { ...row, id: 'old' },
      { ...row, id: 'urgent', priority: 'urgent', created_at: '2026-03-17T09:30:00Z' },
      { ...row, id: 'critical', status: 'completed', is_critical: true, results: {} },
    ];
    db.respond(() => ({ data: list }));
    const { result } = renderHook(() => useLabWorklist(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.orders.map(({ id }) => id)).toEqual([
      'critical',
      'urgent',
      'old',
      'new',
    ]);
  });

  it('fails instead of counting nothing', async () => {
    db.respond(() => ({ error: { message: 'offline' } }));
    const { result } = renderHook(() => useLabOrderStats(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
