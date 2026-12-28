/**
 * Everything the discharge-workflow function does once it knows who is asking. The database client is
 * passed in, so the tests run this file as it is (tests/unit/dischargeService.test.ts).
 *
 * The client uses the service role, which ignores row level security: every read and write below names
 * the hospital of the caller. Who did what is recorded by a trigger in the same transaction as the
 * step (supabase/pending-migrations/20261228_discharge.sql), so it cannot be missed here.
 */
import {
  canCancel,
  canStart,
  clearanceFor,
  isFinished,
  noticesFor,
  refusalFor,
  returnDecision,
  type Clearance,
  type DischargeState,
  type Notice,
  type ReturnTo,
} from './rules.ts';

export interface Payload {
  action: 'initiate' | 'approve' | 'reject' | 'cancel' | 'discharge_ama';
  workflowId?: string;
  patientId?: string;
  consultationId?: string;
  reason?: string;
  /** The queue the caller worked from. Only needed by people who hold more than one of the roles. */
  clearance?: Clearance;
  /** Where to send it back to. The doctor when not given. */
  returnTo?: ReturnTo;
  metadata?: Record<string, unknown>;
}

export interface Actor {
  userId: string;
  /** profiles.id. The discharge records people by this, not by their sign-in id. */
  profileId: string | null;
  hospitalId: string;
  roles: readonly string[];
}

export interface Workflow extends DischargeState {
  id: string;
  hospital_id: string;
  patient_id: string;
}

export interface Reply {
  status: number;
  body: Record<string, unknown>;
}

// The part of the supabase-js client that is used here.
// deno-lint-ignore no-explicit-any
export type Database = { from: (table: string) => any; rpc: (name: string, args: object) => any };

const refuse = (status: number, error: string, code = 'REFUSED'): Reply => ({
  status,
  body: { error, code },
});

function databaseRefused(error: { code?: string; message?: string }): Reply {
  const { status, ...body } = refusalFor(error);
  return { status, body };
}

export async function handleDischarge(
  db: Database,
  actor: Actor,
  payload: Payload,
  log: (stage: string, error: unknown) => void = () => {}
): Promise<Reply> {
  if (!actor.profileId) return refuse(403, 'Your account has no staff profile in this hospital.');
  const reason = payload.reason?.trim() || null;

  const saved = async (
    workflow: Workflow,
    action: Parameters<typeof noticesFor>[0],
    before?: DischargeState
  ): Promise<Reply> => ({
    status: 200,
    body: {
      success: true,
      workflow,
      told: await tell(db, actor, workflow, action, reason, before, log),
    },
  });

  // Leaving against advice may be recorded from the patient. A discharge in progress is then closed.
  let workflowId = payload.workflowId;
  if (payload.action === 'discharge_ama' && !workflowId && payload.patientId) {
    const open = await db
      .from('discharge_workflows')
      .select('id')
      .eq('patient_id', payload.patientId)
      .eq('hospital_id', actor.hospitalId)
      .in('status', ['in_progress', 'staging'])
      .maybeSingle();
    if (open.error) return databaseRefused(open.error);
    workflowId = open.data?.id;
  }

  // --- Starting, and leaving against advice without a discharge in progress --------------------
  const starts = payload.action === 'initiate';
  if (starts || (payload.action === 'discharge_ama' && !workflowId)) {
    if (!canStart(actor.roles)) {
      return refuse(403, 'Only a doctor or an administrator can start a discharge.');
    }
    if (!payload.patientId) return refuse(400, 'patientId is required');
    if (!starts && (reason?.length ?? 0) < 5) {
      return refuse(400, 'Write a reason of at least 5 characters.');
    }

    const patient = await db
      .from('patients')
      .select('id')
      .eq('id', payload.patientId)
      .eq('hospital_id', actor.hospitalId)
      .maybeSingle();
    if (patient.error) return databaseRefused(patient.error);
    if (!patient.data) return refuse(403, 'Forbidden - patient not found in caller hospital');

    if (payload.consultationId) {
      const consultation = await db
        .from('consultations')
        .select('id')
        .eq('id', payload.consultationId)
        .eq('patient_id', payload.patientId)
        .eq('hospital_id', actor.hospitalId)
        .maybeSingle();
      if (consultation.error) return databaseRefused(consultation.error);
      if (!consultation.data) {
        return refuse(403, 'Forbidden - consultation not found for this patient');
      }
    }

    const now = new Date().toISOString();
    const { data, error } = await db
      .from('discharge_workflows')
      .insert({
        hospital_id: actor.hospitalId,
        patient_id: payload.patientId,
        // This hospital system has no admissions, so there is none to name.
        admission_id: null,
        initiated_by: actor.profileId,
        current_step: starts ? 'pharmacist' : 'completed_ama',
        status: starts ? 'staging' : 'completed_ama',
        doctor_signed: true,
        doctor_clearance_by: actor.profileId,
        doctor_clearance_at: now,
        staging_started_at: starts ? now : null,
        clinical_notes: payload.metadata ?? {},
        last_action_by: actor.profileId,
        last_action_at: now,
        metadata: { consultation_id: payload.consultationId ?? null, last_reason: reason },
      })
      .select('*')
      .single();
    if (error) return databaseRefused(error);
    return saved(data as Workflow, starts ? 'started' : 'left_against_advice');
  }

  // --- Every other step is about a discharge that exists ---------------------------------------
  if (!workflowId) return refuse(400, 'workflowId is required');
  const found = await db
    .from('discharge_workflows')
    .select('*')
    .eq('id', workflowId)
    .eq('hospital_id', actor.hospitalId)
    .maybeSingle();
  if (found.error) return databaseRefused(found.error);
  if (!found.data) return refuse(404, 'Workflow not found or access denied');
  const before = found.data as Workflow;

  if (payload.action === 'approve') {
    const decision = clearanceFor(before, actor.roles, payload.clearance);
    if (!decision.ok) return refuse(decision.status, decision.error, 'CONFLICT');
    const { data, error } = await db.rpc('approve_discharge_step', {
      p_workflow_id: before.id,
      p_hospital_id: actor.hospitalId,
      p_expected_step: before.current_step,
      p_actor_id: actor.profileId,
      p_clearance: decision.value,
      p_metadata: { ...payload.metadata, ...(reason ? { reason } : {}) },
    });
    if (error) return databaseRefused(error);
    return saved(
      data as Workflow,
      decision.value === 'doctor' ? 'signed_again' : 'cleared',
      before
    );
  }

  let next: ReturnTo | 'cancelled' | 'completed_ama';
  if (payload.action === 'reject') {
    const decision = returnDecision(before, actor.roles, payload.returnTo ?? 'doctor');
    if (!decision.ok) return refuse(decision.status, decision.error, 'CONFLICT');
    next = decision.value;
  } else {
    if (isFinished(before)) return refuse(409, 'This discharge is already finished.', 'CONFLICT');
    if (payload.action === 'cancel') {
      if (!canCancel(before, actor.roles, actor.profileId)) {
        return refuse(
          403,
          'Only the doctor who started this discharge or an administrator can cancel it.'
        );
      }
      next = 'cancelled';
    } else {
      if (!canStart(actor.roles)) {
        return refuse(403, 'Only a doctor or an administrator can record this.');
      }
      next = 'completed_ama';
    }
  }
  if ((reason?.length ?? 0) < 5) return refuse(400, 'Write a reason of at least 5 characters.');

  const { data, error } = await db.rpc('transition_discharge_workflow', {
    p_workflow_id: before.id,
    p_hospital_id: actor.hospitalId,
    p_expected_step: before.current_step,
    p_next_step: next,
    p_next_status:
      next === 'doctor'
        ? 'in_progress'
        : next === 'cancelled' || next === 'completed_ama'
          ? next
          : 'staging',
    p_actor_id: actor.profileId,
    p_rejection_reason: reason,
    p_metadata: payload.metadata ?? {},
  });
  if (error) return databaseRefused(error);
  return saved(
    data as Workflow,
    next === 'cancelled'
      ? 'cancelled'
      : next === 'completed_ama'
        ? 'left_against_advice'
        : 'sent_back',
    before
  );
}

/**
 * Writes the notices for a step that is already saved, and answers how many people each role has that
 * were told. A failure here does not undo the step; the caller sees a 0 and can say so.
 */
async function tell(
  db: Database,
  actor: Actor,
  workflow: Workflow,
  action: Parameters<typeof noticesFor>[0],
  reason: string | null,
  before: DischargeState | undefined,
  log: (stage: string, error: unknown) => void
): Promise<Partial<Record<Notice['role'], number>>> {
  const told: Partial<Record<Notice['role'], number>> = {};
  const { data: person } = await db
    .from('patients')
    .select('first_name, last_name, mrn')
    .eq('id', workflow.patient_id)
    .eq('hospital_id', actor.hospitalId)
    .maybeSingle();
  const patient = person
    ? `${[person.first_name, person.last_name].filter(Boolean).join(' ')} (${person.mrn})`
    : 'A patient';

  for (const notice of noticesFor(action, workflow, patient, reason, before)) {
    told[notice.role] = 0;
    try {
      const recipients = await activeStaff(
        db,
        actor.hospitalId,
        notice.role,
        workflow.initiated_by
      );
      const others = recipients.filter((userId) => userId !== actor.userId);
      if (others.length === 0) continue;
      const { error } = await db.from('notifications').insert(
        others.map((userId) => ({
          hospital_id: actor.hospitalId,
          recipient_id: userId,
          sender_id: actor.userId,
          type: 'task',
          title: notice.title,
          message: notice.message,
          priority: 'high',
          category: notice.role === 'receptionist' ? 'billing' : 'clinical',
          action_url: '/workflow/discharge',
          metadata: { workflow_id: workflow.id, patient_id: workflow.patient_id },
        }))
      );
      if (error) throw error;
      told[notice.role] = others.length;
    } catch (error) {
      log('discharge_notice', error);
    }
  }
  return told;
}

/** Sign-in ids of the active people to tell. For the doctor: the one who started this discharge. */
async function activeStaff(
  db: Database,
  hospitalId: string,
  role: Notice['role'],
  initiatedBy: string
): Promise<string[]> {
  if (role === 'doctor') {
    const { data, error } = await db
      .from('profiles')
      .select('user_id')
      .eq('id', initiatedBy)
      .eq('hospital_id', hospitalId)
      .eq('is_active', true);
    if (error) throw error;
    if (data?.length) return data.map((row: { user_id: string }) => row.user_id);
  }
  const holders = async (wanted: string) => {
    const roles = await db
      .from('user_roles')
      .select('user_id')
      .eq('hospital_id', hospitalId)
      .eq('role', wanted);
    if (roles.error) throw roles.error;
    const ids = [...new Set((roles.data ?? []).map((row: { user_id: string }) => row.user_id))];
    if (ids.length === 0) return [];
    const active = await db
      .from('profiles')
      .select('user_id')
      .eq('hospital_id', hospitalId)
      .eq('is_active', true)
      .in('user_id', ids);
    if (active.error) throw active.error;
    return (active.data ?? []).map((row: { user_id: string }) => row.user_id);
  };
  const people = await holders(role);
  // An administrator can clear the bill when the hospital has no one at the front desk.
  return people.length || role !== 'receptionist' ? people : holders('admin');
}
