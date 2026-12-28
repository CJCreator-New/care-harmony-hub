/** Imaging orders are rows of `lab_orders`. Every write is checked against the live columns. */
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { needsReadBack } from '@/components/lab/labOrder';
import { imagingOf, reportOf } from '@/components/radiology/imaging';
import {
  useClearForScan,
  useCreateImagingOrder,
  useSaveReading,
  type RadiologyOrder,
} from '@/hooks/useRadiologyOrders';
import { createMockAuthContext } from '@/test/mocks/auth';
import { schemaProblems } from '../support/schema';

const db = await vi.hoisted(async () =>
  (await import('@/test/frontdesk/recordingSupabase')).recordingSupabase()
);
const triggerWorkflow = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: db.client }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => createMockAuthContext({ primaryRole: 'doctor', roles: ['doctor'] }),
}));
vi.mock('@/hooks/useWorkflowOrchestrator', async (original) => ({
  ...(await original<typeof import('@/hooks/useWorkflowOrchestrator')>()),
  useWorkflowOrchestrator: () => ({ triggerWorkflow }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

const row = {
  id: 'study-1',
  hospital_id: 'test-hospital-id',
  patient_id: 'patient-1',
  ordered_by: 'doctor-profile',
  test_name: 'CT head and brain',
  test_category: 'Radiology',
  status: 'pending',
  priority: 'urgent',
  is_critical: false,
  critical_notified_at: null,
  result_notes: 'Fell from a ladder',
  created_at: '2026-03-17T08:00:00Z',
  updated_at: '2026-03-17T08:00:00Z',
  completed_at: null,
  results: { imaging: { modality: 'ct', accession: 'ACC-1', clinicalIndication: 'Head injury' } },
  patient: null,
} as unknown as RadiologyOrder;

/** The stored row, changed by each update, as the database would do. */
let stored: RadiologyOrder;
const updates = () => db.find('lab_orders', 'update').map(({ payload }) => payload!);

beforeEach(() => {
  db.reset();
  stored = structuredClone(row);
  triggerWorkflow.mockReset().mockResolvedValue({ told: 1 });
  db.respond((call) => {
    if (call.table !== 'lab_orders') return undefined;
    if (call.operation === 'update') stored = { ...stored, ...call.payload } as RadiologyOrder;
    if (call.operation === 'insert') return { data: { ...call.payload, id: 'study-2' } };
    return { data: stored };
  });
});

describe('ordering a study', () => {
  it('saves it as a pending order on live columns, from the doctor who is signed in', async () => {
    const { result } = renderHook(() => useCreateImagingOrder(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        patientId: 'patient-1',
        modality: 'ct',
        anatomicalRegion: 'abdomen_pelvis',
        laterality: null,
        contrastProtocol: 'iv_contrast',
        clinicalIndication: ' Pain in the right lower abdomen ',
        priority: 'urgent',
      })
    );
    const [{ payload }] = db.find('lab_orders', 'insert');
    expect(schemaProblems('lab_orders', payload!)).toEqual([]);
    expect(payload).toMatchObject({
      status: 'pending',
      ordered_by: 'test-profile-id',
      patient_id: 'patient-1',
      test_name: 'CT abdomen and pelvis, IV contrast',
      test_category: 'Radiology',
      priority: 'urgent',
    });
    expect(imagingOf(payload as never)).toMatchObject({
      modality: 'ct',
      clinicalIndication: 'Pain in the right lower abdomen',
      accession: expect.stringMatching(/^ACC-CT-/),
    });
  });

  it('reports a refused order instead of losing it', async () => {
    db.respond(() => ({ error: { code: '42501', message: 'row-level security' } }));
    const { result } = renderHook(() => useCreateImagingOrder(), { wrapper });
    await act(() =>
      expect(
        result.current.mutateAsync({
          patientId: 'patient-1',
          modality: 'xray',
          anatomicalRegion: 'extremity_upper',
          laterality: 'Left',
          contrastProtocol: 'none',
          clinicalIndication: 'Fall',
          priority: 'normal',
        })
      ).rejects.toMatchObject({ code: '42501' })
    );
  });
});

describe('the safety check', () => {
  it('starts the scan and keeps what was ordered', async () => {
    const { result } = renderHook(() => useClearForScan(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        order: row,
        answers: {
          patientAge: 41,
          patientGender: 'male',
          modality: 'ct',
          contrastProtocol: 'none',
        },
      })
    );
    const [payload] = updates();
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(payload.status).toBe('in_progress');
    expect(imagingOf(payload as never)).toMatchObject({
      accession: 'ACC-1',
      clinicalIndication: 'Head injury',
      preScanSafety: { patientAge: 41, clearedBy: 'test-profile-id' },
    });
  });

  it('writes nothing when someone else has moved the study on', async () => {
    stored = { ...row, status: 'completed' };
    const { result } = renderHook(() => useClearForScan(), { wrapper });
    await act(() =>
      expect(result.current.mutateAsync({ order: row, answers: {} as never })).rejects.toThrow(
        'not changed'
      )
    );
    expect(updates()).toEqual([]);
  });
});

describe('reading and reporting', () => {
  const reading = {
    impression: 'Acute subdural haematoma on the left.',
    radiologistName: 'Meera Iyer',
    isCritical: true,
    criticalFindingCode: 'ICH-ACUTE',
    studyLink: null,
  };

  it('saves a critical preliminary read, starts the read-back clock and tells the doctor', async () => {
    stored = { ...row, status: 'in_progress' };
    const { result } = renderHook(() => useSaveReading(), { wrapper });
    const outcome = await act(() =>
      result.current.mutateAsync({ order: row, reading: { final: false, ...reading } })
    );
    const [payload] = updates();
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(payload.is_critical).toBe(true);
    expect(payload).not.toHaveProperty('status');
    expect(imagingOf(payload as never).criticalFoundAt).toEqual(expect.any(String));
    expect(needsReadBack(stored)).toBe(true);
    expect(outcome.doctorTold).toBe(true);
    expect(triggerWorkflow.mock.calls[0][0]).toMatchObject({
      type: 'lab.critical_alert',
      data: { labOrderId: 'study-1', criticalSummary: expect.stringContaining('Hemorrhage') },
    });
  });

  it('does not say that the doctor was told when nobody was', async () => {
    stored = { ...row, status: 'in_progress' };
    triggerWorkflow.mockResolvedValue({ told: 0 });
    const { result } = renderHook(() => useSaveReading(), { wrapper });
    const outcome = await act(() =>
      result.current.mutateAsync({ order: row, reading: { final: false, ...reading } })
    );
    expect(outcome.doctorTold).toBe(false);
  });

  it('saves no report before the safety check', async () => {
    const { result } = renderHook(() => useSaveReading(), { wrapper });
    await act(() =>
      expect(
        result.current.mutateAsync({ order: row, reading: { final: false, ...reading } })
      ).rejects.toThrow('not changed')
    );
    expect(updates()).toEqual([]);
    expect(triggerWorkflow).not.toHaveBeenCalled();
  });

  it('signs the report, keeps the order and the first time of the critical finding', async () => {
    const found = '2026-03-17T09:00:00.000Z';
    stored = {
      ...row,
      status: 'in_progress',
      results: { imaging: { modality: 'ct', accession: 'ACC-1', criticalFoundAt: found } },
    };
    const { result } = renderHook(() => useSaveReading(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        order: row,
        reading: {
          final: true,
          ...reading,
          clinicalHistory: 'Head injury',
          technique: 'Plain CT',
          comparison: '',
          findings: 'Crescent-shaped collection, 12 mm.',
        },
      })
    );
    const [payload] = updates();
    expect(schemaProblems('lab_orders', payload, 'update')).toEqual([]);
    expect(payload).toMatchObject({
      status: 'completed',
      completed_at: expect.any(String),
      processed_by: 'test-profile-id',
      result_notes: expect.stringMatching(/^Impression: Acute subdural.*Findings: Crescent/s),
    });
    expect(reportOf(payload as never)).toMatchObject({ radiologistName: 'Meera Iyer' });
    expect(imagingOf(payload as never)).toMatchObject({
      accession: 'ACC-1',
      criticalFoundAt: found,
    });
    // The doctor's note was in the column that the report takes.
    expect(payload.results).toMatchObject({ orderNote: 'Fell from a ladder' });
    // A signature that is not one must not come back.
    expect(JSON.stringify(payload)).not.toMatch(/signature|MD \(Radiology\)/i);
  });
});
