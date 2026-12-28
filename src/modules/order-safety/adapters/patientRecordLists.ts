import { supabase } from '@/integrations/supabase/client';
import type { Json, TablesUpdate } from '@/integrations/supabase/types';
import {
  changeRecordLists,
  readRecordLists,
  sameRecordLists,
  type IntakeClinicalText,
  type PatientRecordLists,
  type RecordListsChange,
} from '../core/intakeRecord';

export type SaveRecordListsResult =
  /** `before` and `version` are `updated_at` before and after this write. */
  | { status: 'saved'; before: string; version: string; lists: PatientRecordLists }
  | { status: 'unchanged'; lists: PatientRecordLists }
  /** Somebody else changed the lists after `seen`. Nothing was written. */
  | { status: 'changed'; lists: PatientRecordLists }
  | { status: 'not-saved'; reason: string };

const notSaved = (reason: string): SaveRecordListsResult => ({ status: 'not-saved', reason });

/**
 * Changes the allergies and medicines on the patient record (CLIN-14). The write goes through only
 * if the record is still the version that was just read, so that two people cannot undo each other.
 * With `seen`, the lists must also be the ones that the person had on screen. Never throws.
 */
export async function savePatientRecordLists(
  patientId: string,
  change: RecordListsChange,
  seen?: PatientRecordLists
): Promise<SaveRecordListsResult> {
  try {
    let lastVersion: string | undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: record, error } = await supabase
        .from('patients')
        .select('allergies, current_medications, updated_at')
        .eq('id', patientId)
        .maybeSingle();
      if (error || !record) return notSaved(error?.message ?? 'patient not found');

      const lists = readRecordLists(record);
      if (seen && !sameRecordLists(seen, lists)) return { status: 'changed', lists };
      // Nobody else wrote in between, so it was the access rules that refused the last try.
      if (attempt > 0 && record.updated_at === lastVersion)
        return notSaved('patient record was not updated (not permitted or not found)');

      const patch = changeRecordLists(record, change);
      if (!patch) return { status: 'unchanged', lists };
      const row: TablesUpdate<'patients'> = {
        ...(patch.allergies && { allergies: patch.allergies }),
        ...(patch.current_medications && {
          current_medications: patch.current_medications as Json[],
        }),
        updated_at: new Date().toISOString(),
      };
      // An update that the access rules refuse changes no row and reports no error, so the row is
      // asked back.
      const { data: updated, error: updateError } = await supabase
        .from('patients')
        .update(row)
        .eq('id', patientId)
        .eq('updated_at', record.updated_at)
        .select('id, updated_at');
      if (updateError) return notSaved(updateError.message);
      if (updated?.[0])
        return {
          status: 'saved',
          before: record.updated_at,
          version: updated[0].updated_at,
          lists: readRecordLists({ ...record, ...patch }),
        };
      lastVersion = record.updated_at;
    }
    return notSaved('the record is being changed by other people, try again');
  } catch (error) {
    return notSaved(error instanceof Error ? error.message : String(error));
  }
}

/**
 * Adds what the patient told the nurse at intake. Callers must warn when `ok` is false, because the
 * prescribing check does not see those allergies.
 */
export async function writeIntakeToPatientRecord(
  patientId: string,
  { allergies, currentMedications }: IntakeClinicalText
): Promise<{ ok: boolean; changed: boolean; error?: string }> {
  if (!patientId) return { ok: false, changed: false, error: 'patient id missing' };
  if (!allergies?.trim() && !currentMedications?.trim()) return { ok: true, changed: false };
  const result = await savePatientRecordLists(patientId, { allergies, currentMedications });
  return result.status === 'not-saved'
    ? { ok: false, changed: false, error: result.reason }
    : { ok: true, changed: result.status === 'saved' };
}
