import { useAuth } from '@/contexts/AuthContext';
import { useAddToQueue, type PriorityLevel } from '@/hooks/useQueue';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { supabase } from '@/integrations/supabase/client';
import type { TablesUpdate } from '@/integrations/supabase/types';
import { useCheckInAppointment } from '@/lib/hooks/appointments';
import { sanitizeForLog } from '@/utils/sanitize';

const ISOLATION_TAG = '[ISOLATION REQUIRED]';

/** The hand-off notice knows no "emergency": it sends that as urgent. */
const noticePriority = (priority: PriorityLevel) =>
  priority === 'emergency' ? 'urgent' : priority;

/** Someone who may be infectious must not sit in a crowded waiting room for long. */
const atLeastUrgent = (priority: PriorityLevel): PriorityLevel =>
  priority === 'emergency' ? priority : 'urgent';

const PRIORITIES: PriorityLevel[] = ['low', 'normal', 'high', 'urgent', 'emergency'];
const rank = (priority: PriorityLevel | null | undefined) =>
  PRIORITIES.indexOf(priority ?? 'normal');

export interface CheckInInput {
  /** The patient as read from the database, with every column it has. */
  patient: {
    id: string;
    first_name: string;
    last_name: string;
    mrn?: string | null;
    is_identity_verified?: boolean | null;
  };
  appointmentId?: string;
  priority?: PriorityLevel;
  isolationRequired?: boolean;
  /** What the patient came for. Shown to the nurse and the doctor in the queue. */
  reason?: string;
  isolationReason?: string;
  /** The person at the desk has seen a photo ID or another proof. */
  identityChecked?: boolean;
}

export interface CheckInResult {
  queueNumber: number;
  /** How many nurses have a notice. 0 means nobody was told, so say it to them. */
  told: number;
  /** The visit is in the queue, but the ID check could not be saved on the record. */
  identityNotSaved: boolean;
}

/**
 * The one way to check in: an appointment or a walk-in, into the shared queue, and the nurses told.
 * Throws when the patient is not in the queue, so a screen can never show a failed check-in as done.
 */
export function useUnifiedCheckIn() {
  const checkInAppointment = useCheckInAppointment();
  const addToQueue = useAddToQueue();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const { profile } = useAuth();

  /**
   * ADR-0008: seeing the ID at the desk opens the full patient portal. The column comes with
   * supabase/migrations/20261113000001. Without it, there is nothing to save.
   */
  const saveIdentityCheck = async (patient: CheckInInput['patient']): Promise<boolean> => {
    if (patient.is_identity_verified !== false) return true;
    const update = {
      updated_at: new Date().toISOString(),
      is_identity_verified: true,
      identity_verified_at: new Date().toISOString(),
      identity_verified_by: profile?.id ?? null,
    } satisfies TablesUpdate<'patients'> & Record<string, unknown>;
    // The row is asked back: a change that the database refuses comes without an error.
    const { data, error } = await supabase
      .from('patients')
      .update(update)
      .eq('id', patient.id)
      .select('id')
      .maybeSingle();
    if (error) console.error('Identity check not saved:', sanitizeForLog(error.message));
    return !!data;
  };

  /**
   * A patient who was already waiting keeps their place in the queue. What the desk entered now
   * (a reason, a higher priority, an isolation warning) still has to reach that entry.
   */
  const completeEntry = async (
    entry: { id: string; notes?: string | null; priority?: PriorityLevel | null },
    entered: { notes?: string; priority?: PriorityLevel },
    patient: CheckInInput['patient']
  ): Promise<PriorityLevel> => {
    const failed = (cause: unknown) => {
      console.error('Queue entry not completed:', sanitizeForLog(cause));
      return new Error(
        `${patient.first_name} is in the queue, but the priority, reason or isolation warning was not saved. Tell the nurse now, then try again.`
      );
    };

    let current = entry;
    if (!('notes' in entry)) {
      const { data, error } = await supabase
        .from('patient_queue')
        .select('id, notes, priority')
        .eq('id', entry.id)
        .single();
      if (error) throw failed(error);
      current = data;
    }

    const update: TablesUpdate<'patient_queue'> = {};
    if (entered.notes && !current.notes?.includes(entered.notes)) {
      update.notes = [entered.notes, current.notes].filter(Boolean).join('\n');
    }
    if (entered.priority && rank(entered.priority) > rank(current.priority)) {
      update.priority = entered.priority;
    }
    if (Object.keys(update).length > 0) {
      const { data, error } = await supabase
        .from('patient_queue')
        .update(update)
        .eq('id', entry.id)
        .select('id')
        .maybeSingle();
      if (error || !data) throw failed(error ?? 'refused by the database');
    }
    return update.priority ?? current.priority ?? 'normal';
  };

  const checkIn = async ({
    patient,
    appointmentId,
    priority,
    isolationRequired = false,
    reason,
    isolationReason,
    identityChecked = false,
  }: CheckInInput): Promise<CheckInResult> => {
    const wanted = isolationRequired ? atLeastUrgent(priority ?? 'normal') : priority;
    const notes =
      [
        isolationRequired &&
          `${ISOLATION_TAG} ${isolationReason?.trim() || 'Contagious symptoms seen at the front desk'}`,
        reason?.trim(),
      ]
        .filter(Boolean)
        .join('\n') || undefined;

    const entry = appointmentId
      ? await checkInAppointment.mutateAsync({ appointmentId, priority: wanted, notes })
      : await addToQueue.mutateAsync({
          patientId: patient.id,
          priority: wanted ?? 'normal',
          notes,
        });

    const savedPriority = await completeEntry(entry, { notes, priority: wanted }, patient);

    const [{ told }, identitySaved] = await Promise.all([
      triggerWorkflow({
        type: WORKFLOW_EVENT_TYPES.PATIENT_CHECKED_IN,
        patientId: patient.id,
        priority: noticePriority(savedPriority),
        data: {
          patientName: `${patient.first_name} ${patient.last_name}`.trim(),
          queueNumber: entry.queue_number,
          appointmentId,
          mrn: patient.mrn || undefined,
          isolationRequired,
        },
      }),
      identityChecked ? saveIdentityCheck(patient) : true,
    ]);

    return { queueNumber: entry.queue_number, told, identityNotSaved: !identitySaved };
  };

  return {
    checkIn,
    isPending: checkInAppointment.isPending || addToQueue.isPending,
  };
}
