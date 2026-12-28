import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import type { PrescriptionDraft } from '@/components/consultations/finishVisit';
import { useAuth } from '@/contexts/AuthContext';
import { WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { supabase } from '@/integrations/supabase/client';
import type { TablesUpdate } from '@/integrations/supabase/types';
import { appendToThread } from '@/lib/clinical/prescriptionThread';
import {
  buildPrescriptionSafetyColumns,
  type SafetyClearanceReceipt,
  type SafetyFinding,
} from '@/modules/order-safety';

/** One medicine on a prescription, as the database holds it. */
export interface PrescribedMedicine {
  id: string;
  medication_id: string | null;
  medication_name: string;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  quantity: number | null;
  instructions: string | null;
}

export interface AskedPrescription {
  id: string;
  patient_id: string;
  notes: string | null;
  updated_at: string;
  patient: { first_name: string; last_name: string; mrn: string | null } | null;
  items: PrescribedMedicine[];
}

/** This doctor's prescriptions that the pharmacy holds until a question is answered. */
export function usePharmacistQuestions() {
  const { profile, hospital } = useAuth();
  return useQuery({
    // Shares the "prescriptions" prefix, so every change in the pharmacy refreshes it too.
    queryKey: ['prescriptions', 'questions', profile?.id],
    enabled: !!profile?.id && !!hospital?.id,
    refetchInterval: 60_000,
    queryFn: async (): Promise<AskedPrescription[]> => {
      const { data, error } = await supabase
        .from('prescriptions')
        .select(
          `id, patient_id, notes, updated_at,
          patient:patients(first_name, last_name, mrn),
          items:prescription_items(id, medication_id, medication_name, dosage, frequency, duration, quantity, instructions)`
        )
        .eq('hospital_id', hospital!.id)
        .eq('prescribed_by', profile!.id)
        .eq('status', 'pending_clarification')
        .order('updated_at', { ascending: true });
      if (error) throw error;
      return data as unknown as AskedPrescription[];
    },
  });
}

export interface ChangedMedicine {
  before: PrescribedMedicine;
  after: PrescriptionDraft;
}

const FIELDS = {
  medication_name: 'medicine',
  dosage: 'dose',
  frequency: 'how often',
  duration: 'how long',
  quantity: 'quantity',
  instructions: 'instructions',
} as const;
type Field = keyof typeof FIELDS;

const text = (value: string | number | null | undefined) => String(value ?? '').trim();

const changedFields = ({ before, after }: ChangedMedicine) =>
  (Object.keys(FIELDS) as Field[]).filter((field) => text(before[field]) !== text(after[field]));

/** Changes in words, for the pharmacist: "Amoxicillin: dose from 500 mg to 250 mg". */
export function describeChange(change: ChangedMedicine): string {
  const parts = changedFields(change).map((field) => {
    const before = text(change.before[field]);
    const after = text(change.after[field]);
    if (!before) return `${FIELDS[field]} ${after} (nothing was written before)`;
    return after
      ? `${FIELDS[field]} from ${before} to ${after}`
      : `${FIELDS[field]} ${before} removed`;
  });
  return parts.length > 0 ? `${change.before.medication_name}: ${parts.join(', ')}` : '';
}

interface Answer {
  prescription: AskedPrescription;
  changes: ChangedMedicine[];
  text: string;
  /** "cancelled" stops the prescription instead of sending it back to the pharmacy. */
  status: 'pending' | 'cancelled';
  /** The safety check of the changed medicines. */
  safety?: { findings: readonly SafetyFinding[]; receipt: SafetyClearanceReceipt };
}

/**
 * Answers the pharmacist: medicines first, then the prescription itself. While the last step has
 * not happened the pharmacy cannot dispense, so a failure half-way is safe, and pressing the
 * button again writes the same values once more.
 */
export function useAnswerPharmacist() {
  const { user, profile, hospital } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (answer: Answer) => {
      const { prescription, status, safety } = answer;
      if (!user?.id || !hospital?.id) throw new Error('You are signed out. Nothing was changed.');
      const changes = answer.changes.filter((change) => changedFields(change).length > 0);
      const message = [...changes.map(describeChange), answer.text.trim()]
        .filter(Boolean)
        .join('. ');
      if (!message) throw new Error('Write an answer or change a medicine first.');

      // The pharmacist may have written more, or closed the question, since the list was read.
      const { data: now, error: readError } = await supabase
        .from('prescriptions')
        .select('status, notes')
        .eq('id', prescription.id)
        .maybeSingle();
      if (readError) throw new Error('Could not read the prescription. Nothing was changed.');
      if (now?.status !== 'pending_clarification') {
        throw new Error('The pharmacy is no longer waiting for this answer. Nothing was changed.');
      }

      for (const [index, { before, after }] of changes.entries()) {
        const { data, error } = await supabase
          .from('prescription_items')
          .update({
            medication_id: after.medication_id ?? null,
            medication_name: after.medication_name.trim(),
            dosage: after.dosage.trim(),
            frequency: after.frequency.trim(),
            duration: after.duration.trim(),
            quantity: after.quantity ?? null,
            instructions: after.instructions.trim() || null,
          })
          .eq('id', before.id)
          .select('id');
        if (error || !data?.length) {
          const saved = changes.slice(0, index).map((change) => change.before.medication_name);
          throw new Error(
            `${before.medication_name} was not changed${
              saved.length > 0 ? ` (${saved.join(', ')} was)` : ''
            }, and the pharmacy is still waiting. Try again.`
          );
        }
      }

      const header: TablesUpdate<'prescriptions'> = {
        status,
        notes: appendToThread(
          now.notes,
          'doctor',
          status === 'cancelled' ? `Prescription cancelled. ${message}` : message
        ),
        updated_at: new Date().toISOString(),
        ...(safety &&
          (buildPrescriptionSafetyColumns(
            safety.findings,
            safety.receipt
          ) as unknown as TablesUpdate<'prescriptions'>)),
      };
      const { data: sent, error: sendError } = await supabase
        .from('prescriptions')
        .update(header)
        .eq('id', prescription.id)
        .eq('status', 'pending_clarification')
        .select('id');
      if (sendError || !sent?.length) {
        throw new Error(
          `The answer was not sent.${changes.length > 0 ? ' The changed medicines are saved.' : ''} The pharmacy is still waiting. Try again.`
        );
      }

      const { error: logError } = await supabase.from('activity_logs').insert({
        user_id: user.id,
        hospital_id: hospital.id,
        action_type: changes.length > 0 ? 'prescription_amended' : 'prescription_answered',
        entity_type: 'prescription',
        entity_id: prescription.id,
        severity: 'info',
        old_values: JSON.parse(JSON.stringify(changes.map(({ before }) => before))),
        new_values: JSON.parse(
          JSON.stringify(changes.map(({ before, after }) => ({ ...after, id: before.id })))
        ),
        details: { patient_id: prescription.patient_id, message, status },
      });

      // The reminder that came with the question. The dashboard no longer needs it.
      if (profile?.id) {
        await supabase
          .from('task_assignments')
          .update({ status: 'completed', completed_at: new Date().toISOString() })
          .eq('assigned_to', profile.id)
          .eq('patient_id', prescription.patient_id)
          .eq('task_type', WORKFLOW_EVENT_TYPES.PRESCRIPTION_CLARIFICATION_REQUESTED)
          .neq('status', 'completed');
      }
      return { status, isLogged: !logError };
    },
    onSuccess: ({ status, isLogged }) => {
      toast.success(
        status === 'cancelled'
          ? 'Prescription cancelled'
          : 'Answer sent. The prescription is back in the pharmacy list.'
      );
      if (!isLogged) {
        toast.warning('The activity log entry was not saved. The answer is on the prescription.');
      }
    },
    // Also after a failure: the list then shows what the database really holds.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
      void queryClient.invalidateQueries({ queryKey: ['task-assignments'] });
    },
  });
}
