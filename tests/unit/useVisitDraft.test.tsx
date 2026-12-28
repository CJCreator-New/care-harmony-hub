import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const write = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/useConsultations', async (original) => ({
  ...(await original<object>()),
  useUpdateConsultation: () => ({ mutateAsync: write }),
}));

import { draftFrom, stepProgress, useVisitDraft } from '@/components/consultations/useVisitDraft';
import { schemaProblems } from '../support/schema';

const note = (over: object = {}) =>
  ({ id: 'visit-1', current_step: 2, status: 'clinical_assessment', ...over }) as any;

/** A save that waits until the test lets it finish. */
function heldSave() {
  let finish!: () => void;
  let fail!: (error: Error) => void;
  write.mockImplementationOnce(
    () =>
      new Promise<void>((resolve, reject) => {
        finish = resolve;
        fail = reject;
      })
  );
  return { finish: () => finish(), fail: (message: string) => fail(new Error(message)) };
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const open = (consultation = note(), canWrite = true) =>
  renderHook(({ record }) => useVisitDraft(record, canWrite), {
    initialProps: { record: consultation },
  });

beforeEach(() => {
  vi.useFakeTimers();
  write.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());

describe('autosave of the visit note', () => {
  it('saves what was typed while the last save was still running', async () => {
    const { result } = open();
    const first = heldSave();
    act(() => result.current.update('chief_complaint', 'Cough'));
    await wait(1500);
    expect(result.current.status).toBe('saving');

    act(() => result.current.update('chief_complaint', 'Cough for three days'));
    await act(async () => first.finish());
    expect(result.current.status).toBe('unsaved');

    await wait(1500);
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith({
      id: 'visit-1',
      chief_complaint: 'Cough for three days',
    });
    expect(result.current.status).toBe('saved');
  });

  it('keeps the text and tries again when a save fails', async () => {
    const { result } = open();
    write.mockRejectedValueOnce(new Error('offline'));
    act(() => result.current.update('treatment_plan', 'Rest and fluids'));
    await wait(1500);
    expect(result.current.status).toBe('failed');
    expect(result.current.draft.treatment_plan).toBe('Rest and fluids');

    await wait(10_000);
    expect(write).toHaveBeenLastCalledWith({ id: 'visit-1', treatment_plan: 'Rest and fluids' });
    expect(result.current.status).toBe('saved');
  });

  it('sends only what changed, so that nobody else is overwritten', async () => {
    const { result } = open(note({ chief_complaint: 'Fever', vitals: { heart_rate: '90' } }));
    act(() => result.current.update('symptoms', (now) => [...now, 'Chills']));
    await wait(1500);
    expect(write.mock.calls).toEqual([[{ id: 'visit-1', symptoms: ['Chills'] }]]);
  });

  it('saves somebody who types without a pause', async () => {
    const { result } = open();
    for (let second = 0; second < 16; second++) {
      act(() => result.current.update('clinical_notes', 'x'.repeat(second + 1)));
      await wait(1000);
    }
    expect(write).toHaveBeenCalled();
  });

  it('saves on leaving the page, and guards the tab until it is saved', async () => {
    const { result, unmount } = open();
    act(() => result.current.update('handoff_notes', 'Wheelchair'));
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    unmount();
    await wait(0);
    expect(write).toHaveBeenCalledWith({ id: 'visit-1', handoff_notes: 'Wheelchair' });
  });

  it('does not undo typing when the saved record comes back', async () => {
    const { result, rerender } = open();
    act(() => result.current.update('chief_complaint', 'Headache'));
    rerender({ record: note({ chief_complaint: 'Old text' }) });
    expect(result.current.draft.chief_complaint).toBe('Headache');
  });

  it('writes nothing for a reader', async () => {
    const { result } = open(note(), false);
    act(() => result.current.update('chief_complaint', 'Cough'));
    await wait(5000);
    expect(write).not.toHaveBeenCalled();
    expect(result.current.draft.chief_complaint).toBe('');
  });

  it('fits the live columns, whatever was filled in', async () => {
    const { result } = open();
    const { draft } = result.current;
    act(() => {
      for (const field of Object.keys(draft) as (keyof typeof draft)[]) {
        result.current.update(field, draft[field] as never);
      }
    });
    await wait(1500);
    const { id: _id, ...payload } = write.mock.calls[0][0];
    expect(Object.keys(payload)).toHaveLength(Object.keys(draft).length);
    expect(payload.follow_up_date).toBeNull();
    expect(schemaProblems('consultations', payload, 'update')).toEqual([]);
  });
});

describe('opening a note', () => {
  it('shows the saved history again', () => {
    const { result } = open(note({ history_of_present_illness: 'Onset: Monday' }));
    expect(result.current.draft.history_of_present_illness).toBe('Onset: Monday');
  });

  it('never shows ciphertext, and reads the note again when it can', () => {
    const { result, rerender } = open(note({ chief_complaint: '__ENCRYPTED__1' }));
    expect(result.current.draft.chief_complaint).toBe('');
    rerender({ record: note({ chief_complaint: 'Cough' }) });
    expect(result.current.draft.chief_complaint).toBe('Cough');
  });

  it('reads older notes: one name for a medicine, and names for coded diagnoses', () => {
    const draft = draftFrom(
      note({
        prescriptions: [{ medication: 'Metformin' }],
        diagnoses: [{ icd_code: 'J06.9', description: 'Common cold' }],
      })
    );
    expect(draft.prescriptions[0].medication_name).toBe('Metformin');
    expect(draft.final_diagnosis).toEqual(['Common cold']);
  });

  it('moves the note forward, never back', () => {
    expect(stepProgress(note(), 3)).toEqual({ current_step: 3, status: 'treatment_planning' });
    expect(stepProgress(note({ current_step: 4 }), 3)).toEqual({});
  });
});
