import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables, TablesInsert } from '@/integrations/supabase/types';
import { useAuth } from '@/contexts/AuthContext';
import type { QueueEntry } from '@/hooks/useQueue';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { refreshPatientRecord } from '@/lib/hooks/patients/refreshPatientRecord';
import { writeIntakeToPatientRecord } from '@/modules/order-safety';

export type PrepEntry = Pick<
  QueueEntry,
  'id' | 'patient_id' | 'appointment_id' | 'status' | 'assigned_to' | 'queue_number'
>;

export interface PrepInput {
  entry: PrepEntry;
  patientName: string;
  /** Vitals to save now. Null when they are saved already, or were not taken. */
  vitals: TablesInsert<'vital_signs'> | null;
  /** This visit has vitals, from now or from earlier. */
  hasVitals: boolean;
  vitalsNotTaken?: string;
  complaint: string;
  newAllergies: string;
  allergiesChecked: boolean;
  newMedicines: string;
  medicinesChecked: boolean;
  note: string;
  /** False when a critical notice about this patient is already with the doctor. */
  tellDoctor: boolean;
}

export interface PrepResult {
  /** How many doctors have the "ready" notice. */
  told: number;
  /** False when allergies or medicines did not reach the patient record. */
  recordUpdated: boolean;
}

/** Says how far preparation came. The patient is still "to prepare" in every case. */
export class PrepNotSavedError extends Error {}

const DUPLICATE = '23505';

/**
 * What the doctor reads first. `useGetOrCreateConsultation` starts the note's complaint from it, so
 * the complaint is the first line.
 */
export const prepNotes = (
  { complaint, note, vitalsNotTaken, newAllergies, newMedicines }: PrepInput,
  recordUpdated: boolean
) =>
  [
    complaint.trim(),
    note.trim() && `Nurse: ${note.trim()}`,
    vitalsNotTaken?.trim() && `Vitals not taken: ${vitalsNotTaken.trim()}`,
    !recordUpdated &&
      newAllergies.trim() &&
      `Allergies told to the nurse, NOT on the record: ${newAllergies.trim()}`,
    !recordUpdated &&
      newMedicines.trim() &&
      `Medicines told to the nurse, NOT on the record: ${newMedicines.trim()}`,
  ]
    .filter(Boolean)
    .join('\n');

/**
 * Finishes nurse preparation. "Ready for doctor" is written last, so a failure at any step leaves
 * the patient on the nurse's list. Every step can be repeated: the vitals row has its own id, and
 * a visit keeps one checklist.
 */
async function savePrep(input: PrepInput, hospitalId: string, nurseId: string) {
  const { entry } = input;

  if (input.vitals) {
    const { error } = await supabase.from('vital_signs').insert(input.vitals);
    if (error && error.code !== DUPLICATE)
      throw new PrepNotSavedError('Nothing was saved. The patient is still to be prepared.');
  }
  const soFar = input.vitals ? 'The vitals are saved. ' : '';

  // The prescribing checks read allergies and medicines from the patient record (CLIN-14).
  const intake = await writeIntakeToPatientRecord(entry.patient_id, {
    allergies: input.newAllergies,
    currentMedications: input.newMedicines,
  });

  if (entry.status === 'in_prep') {
    const { error } = await supabase
      .from('patient_queue')
      .update({ status: 'waiting' })
      .eq('id', entry.id)
      .eq('status', 'in_prep');
    if (error)
      throw new PrepNotSavedError(`${soFar}The patient is not marked ready yet. Try again.`);
  }

  const checklist = {
    nurse_id: nurseId,
    vitals_completed: input.hasVitals,
    chief_complaint_recorded: true,
    allergies_verified: input.allergiesChecked || !!input.newAllergies.trim(),
    medications_reviewed: input.medicinesChecked || !!input.newMedicines.trim(),
    ready_for_doctor: true,
    completed_at: new Date().toISOString(),
    notes: prepNotes(input, intake.ok),
  };
  const { data: existing, error: readError } = await supabase
    .from('patient_prep_checklists')
    .select('id')
    .eq('queue_entry_id', entry.id)
    .order('created_at', { ascending: false })
    .limit(1);
  const { error } = readError
    ? { error: readError }
    : existing?.[0]
      ? await supabase.from('patient_prep_checklists').update(checklist).eq('id', existing[0].id)
      : await supabase.from('patient_prep_checklists').insert({
          ...checklist,
          hospital_id: hospitalId,
          patient_id: entry.patient_id,
          queue_entry_id: entry.id,
          appointment_id: entry.appointment_id,
        });
  if (error) throw new PrepNotSavedError(`${soFar}The patient is not marked ready yet. Try again.`);

  return { recordUpdated: intake.ok };
}

export function useCompletePrep() {
  const { profile, hospital } = useAuth();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const queryClient = useQueryClient();

  return useCallback(
    async (input: PrepInput): Promise<PrepResult> => {
      if (!profile?.id || !hospital?.id)
        throw new PrepNotSavedError('Your profile has not loaded, so nothing is saved.');

      const { recordUpdated } = await savePrep(input, hospital.id, profile.id);
      void refreshPatientRecord(queryClient);
      void queryClient.invalidateQueries({ queryKey: ['vital-signs'] });

      if (!input.tellDoctor) return { told: 0, recordUpdated };
      const { entry, patientName } = input;
      const { told } = await triggerWorkflow({
        type: WORKFLOW_EVENT_TYPES.PATIENT_READY_FOR_DOCTOR,
        sourceRole: 'nurse',
        patientId: entry.patient_id,
        data: {
          patientName,
          queueEntryId: entry.id,
          queueNumber: entry.queue_number,
          ...(entry.assigned_to ? { doctorId: entry.assigned_to } : {}),
        },
        priority: 'normal',
      });
      return { told, recordUpdated };
    },
    [profile?.id, hospital?.id, triggerWorkflow, queryClient]
  );
}

/** The newest vitals taken since this patient checked in, so that nobody types them twice. */
export function useVitalsThisVisit(entry: Pick<QueueEntry, 'patient_id' | 'check_in_time'>) {
  return useQuery({
    queryKey: ['vital-signs', 'visit', entry.patient_id, entry.check_in_time],
    queryFn: async (): Promise<Tables<'vital_signs'> | null> => {
      const { data, error } = await supabase
        .from('vital_signs')
        .select('*')
        .eq('patient_id', entry.patient_id)
        .gte('recorded_at', entry.check_in_time)
        .order('recorded_at', { ascending: false })
        .limit(1);
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
}
