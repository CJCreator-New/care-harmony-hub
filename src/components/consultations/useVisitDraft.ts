import { useCallback, useEffect, useRef, useState } from 'react';

import {
  CONSULTATION_STEPS,
  useUpdateConsultation,
  type Consultation,
  type ConsultationUpdate,
} from '@/hooks/useConsultations';
import type { StructuredDiagnosis } from '@/types/icd10';
import { shouldHydrateConsultationForm } from './consultationFormState';
import type { LabOrderDraft, PrescriptionDraft } from './finishVisit';

export interface ReferralDraft {
  specialty: string;
  reason: string;
  urgency: string;
}

/** Everything the doctor can write in a visit note. Each field has a column of the same name. */
export interface VisitDraft {
  chief_complaint: string;
  history_of_present_illness: string;
  vitals: Record<string, any>;
  physical_examination: Record<string, string>;
  symptoms: string[];
  diagnoses: StructuredDiagnosis[];
  final_diagnosis: string[];
  treatment_plan: string;
  prescriptions: PrescriptionDraft[];
  lab_orders: LabOrderDraft[];
  referrals: ReferralDraft[];
  clinical_notes: string;
  follow_up_date: string;
  follow_up_notes: string;
  handoff_notes: string;
}

export type VisitField = keyof VisitDraft;
export type UpdateVisit = <F extends VisitField>(
  field: F,
  value: VisitDraft[F] | ((current: VisitDraft[F]) => VisitDraft[F])
) => void;

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'failed';

const EMPTY: VisitDraft = {
  chief_complaint: '',
  history_of_present_illness: '',
  vitals: {},
  physical_examination: {},
  symptoms: [],
  diagnoses: [],
  final_diagnosis: [],
  treatment_plan: '',
  prescriptions: [],
  lab_orders: [],
  referrals: [],
  clinical_notes: '',
  follow_up_date: '',
  follow_up_notes: '',
  handoff_notes: '',
};

/** Older notes hold plain text or a code where newer ones hold a coded diagnosis. */
const namesOf = (diagnoses: unknown): string[] =>
  (Array.isArray(diagnoses) ? diagnoses : [])
    .map((entry) =>
      typeof entry === 'string'
        ? entry
        : entry?.description || entry?.short_description || entry?.icd_code
    )
    .filter(Boolean);

/** Text that could not be decrypted must not be shown as the doctor's words, or saved over them. */
const isUnreadable = (value: unknown) =>
  typeof value === 'string' && (value.startsWith('__ENCRYPTED__') || value === '[Encrypted]');

export const unreadableFields = (consultation: Consultation): VisitField[] =>
  (Object.keys(EMPTY) as VisitField[]).filter((field) => isUnreadable(consultation[field]));

export function draftFrom(consultation: Consultation): VisitDraft {
  const draft: Record<string, unknown> = {};
  for (const [field, empty] of Object.entries(EMPTY)) {
    const value = consultation[field as VisitField];
    draft[field] = value && !isUnreadable(value) ? value : empty;
  }
  const visit = draft as unknown as VisitDraft;
  return {
    ...visit,
    final_diagnosis: visit.final_diagnosis.length
      ? visit.final_diagnosis
      : namesOf(visit.diagnoses),
    prescriptions: visit.prescriptions.map((item) => ({
      ...item,
      medication_name:
        item.medication_name || (item as unknown as { medication?: string }).medication || '',
    })),
  };
}

const PAUSE_MS = 1500;
/** Somebody who types without a pause is still saved this often. */
const LONGEST_WAIT_MS = 15_000;
const RETRY_MS = 10_000;

/**
 * The visit note as it is on screen, saved while the doctor writes.
 *
 * Only what changed is sent, one save at a time and in order. What is typed during a save is
 * saved next, and a failed save keeps the text and tries again: `saved` always means that
 * everything on screen is in the record.
 */
export function useVisitDraft(consultation: Consultation | null | undefined, canWrite: boolean) {
  const { mutateAsync: write } = useUpdateConsultation();
  const [draft, setDraft] = useState<VisitDraft>(EMPTY);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  const latest = useRef(EMPTY);
  const unsaved = useRef(new Set<VisitField>());
  const unsavedSince = useRef(0);
  const isSaving = useRef(false);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const hydratedId = useRef<string | null>(null);

  // CLIN-06: copied from the record once. Every save refetches it, and copying it again would
  // undo what was typed since. A record that could not be read in full is copied again when it
  // can, until the doctor has written something.
  useEffect(() => {
    if (!consultation || !shouldHydrateConsultationForm(hydratedId.current, consultation.id)) {
      return;
    }
    if (unreadableFields(consultation).length === 0) hydratedId.current = consultation.id;
    latest.current = draftFrom(consultation);
    setDraft(latest.current);
  }, [consultation]);

  const id = consultation?.id;
  const save = useCallback(
    (also: ConsultationUpdate = {}): Promise<void> => {
      const run = async () => {
        const fields = [...unsaved.current];
        if (!id || (fields.length === 0 && Object.keys(also).length === 0)) return;
        unsaved.current.clear();
        isSaving.current = true;
        setStatus('saving');
        try {
          const changed = Object.fromEntries(
            fields.map((field) => [field, latest.current[field]])
          ) as ConsultationUpdate;
          if (changed.follow_up_date !== undefined) changed.follow_up_date ||= null;
          await write({ id, ...changed, ...also });
          setSavedAt(new Date());
          setStatus(unsaved.current.size > 0 ? 'unsaved' : 'saved');
        } catch (error) {
          fields.forEach((field) => unsaved.current.add(field));
          setStatus(unsaved.current.size > 0 ? 'failed' : 'saved');
          throw error;
        } finally {
          isSaving.current = false;
        }
      };
      const turn = queue.current.then(run);
      queue.current = turn.catch(() => {});
      return turn;
    },
    [id, write]
  );

  const update = useCallback<UpdateVisit>(
    (field, value) => {
      if (!canWrite) return;
      hydratedId.current = id ?? null;
      const next =
        typeof value === 'function'
          ? (value as (current: VisitDraft[typeof field]) => VisitDraft[typeof field])(
              latest.current[field]
            )
          : value;
      latest.current = { ...latest.current, [field]: next };
      if (unsaved.current.size === 0) unsavedSince.current = Date.now();
      unsaved.current.add(field);
      if (field === 'diagnoses') {
        latest.current.final_diagnosis = namesOf(next);
        unsaved.current.add('final_diagnosis');
      }
      setDraft(latest.current);
      setStatus((now) => (now === 'saving' ? now : 'unsaved'));
    },
    [canWrite, id]
  );

  useEffect(() => {
    if (status !== 'unsaved' && status !== 'failed') return;
    const longest = unsavedSince.current + LONGEST_WAIT_MS - Date.now();
    const wait = status === 'failed' ? RETRY_MS : Math.max(0, Math.min(PAUSE_MS, longest));
    // The hook that writes has already said why, and `status` says that it was not saved.
    const timer = setTimeout(() => void save().catch(() => {}), wait);
    return () => clearTimeout(timer);
  }, [status, draft, save]);

  // Leaving the page, or putting the phone away, saves what is left.
  const saveNow = useRef(save);
  saveNow.current = save;
  useEffect(() => {
    const saveIfNeeded = () => {
      if (unsaved.current.size > 0) void saveNow.current().catch(() => {});
    };
    const onHide = () => document.visibilityState === 'hidden' && saveIfNeeded();
    const onUnload = (event: BeforeUnloadEvent) => {
      if (unsaved.current.size === 0 && !isSaving.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onUnload);
      saveIfNeeded();
    };
  }, []);

  return { draft, update, save, status, savedAt };
}

export type VisitNote = ReturnType<typeof useVisitDraft>;

/** Where the note is after `step` is done. It never goes back. */
export function stepProgress(consultation: Consultation, next: number): ConsultationUpdate {
  if (next <= consultation.current_step) return {};
  const step = CONSULTATION_STEPS[next - 1];
  return step ? { current_step: step.step, status: step.status } : {};
}
