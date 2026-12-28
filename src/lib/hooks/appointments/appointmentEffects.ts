import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import { hasAnyAllowedRole } from '@/lib/permissions';
import type { UserRole } from '@/types/auth';
import { sanitizeForLog } from '@/utils/sanitize';

/** Who the database lets change single slots. */
export const EDITS_SLOTS: UserRole[] = ['admin', 'doctor', 'receptionist'];

/**
 * A nurse may change an appointment, but not the slot it holds, and the database refuses that
 * without an error: the time would stay taken for good. So this throws before anything is saved.
 */
export async function assertMayChangeSlot(
  roles: UserRole[],
  { slotId, appointmentId }: { slotId?: string; appointmentId?: string }
) {
  if (hasAnyAllowedRole(roles, EDITS_SLOTS)) return;
  let holdsSlot = !!slotId;
  if (!holdsSlot && appointmentId) {
    const { data, error } = await supabase
      .from('time_slots')
      .select('id')
      .eq('appointment_id', appointmentId)
      .limit(1);
    if (error) throw error;
    holdsSlot = !!data?.length;
  }
  if (holdsSlot) {
    throw new Error(
      'Only the front desk, the doctor or an administrator can change the times of this day. Ask one of them.'
    );
  }
}

/**
 * `told`: a message is in the patient's portal. `no_sign_in`: they have no portal account.
 * `failed`: the message was not saved. In the last two cases somebody has to phone the patient.
 */
export type PatientNotice = 'told' | 'no_sign_in' | 'failed';

/** Puts a message about an appointment in the patient's portal. Never throws. */
export async function tellPatient({
  patientId,
  hospitalId,
  senderId,
  title,
  message,
}: {
  patientId: string;
  hospitalId: string;
  senderId?: string;
  title: string;
  message: string;
}): Promise<PatientNotice> {
  try {
    const { data: patient, error } = await supabase
      .from('patients')
      .select('user_id')
      .eq('id', patientId)
      .single();
    if (error) throw error;
    if (!patient.user_id) return 'no_sign_in';

    const notice: TablesInsert<'notifications'> = {
      hospital_id: hospitalId,
      recipient_id: patient.user_id,
      sender_id: senderId ?? null,
      type: 'appointment_reminder',
      category: 'administrative',
      priority: 'high',
      title,
      message,
      action_url: '/patient/appointments',
    };
    const { error: noticeError } = await supabase.from('notifications').insert(notice);
    if (noticeError) throw noticeError;
    return 'told';
  } catch (error) {
    console.error('Appointment message not saved:', sanitizeForLog(error));
    return 'failed';
  }
}

/** What the desk still has to do after a change the patient did not make themselves. */
export const noticeText = (notice: PatientNotice) =>
  ({
    told: 'The patient has a message in the portal.',
    no_sign_in: 'The patient does not use the portal, so phone them.',
    failed: 'The message to the patient was not saved, so phone them.',
  })[notice];

/** Gives a cancelled or moved appointment's time back to the doctor's day. Never throws. */
export async function releaseSlot(appointmentId: string) {
  const { error } = await supabase
    .from('time_slots')
    .update({ is_booked: false, appointment_id: null })
    .eq('appointment_id', appointmentId);
  if (error) console.error('Time slot not released:', sanitizeForLog(error.message));
}
