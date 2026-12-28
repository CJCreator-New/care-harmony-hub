import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { format, isValid, parseISO } from 'date-fns';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import type { UserRole } from '@/types/auth';
import { sanitizeLogMessage } from '@/utils/sanitize';

/**
 * Hand-off notices: when one role finishes a step, the person or role that acts next is
 * told. The rules are the fixed table `HANDOFFS` below. A notice is a row in
 * `notifications`; where a named person has work to do that no queue shows them, it is
 * also a row in `task_assignments`.
 *
 * `triggerWorkflow` never throws and never holds up the caller for long: one attempt,
 * at most `TIME_LIMIT_MS`. It returns how many people were told. A screen may say
 * "told" only when that is more than 0.
 */
export const WORKFLOW_EVENT_TYPES = {
  // Patient Journey Events
  PATIENT_CHECKED_IN: 'patient.checked_in',
  VITALS_RECORDED: 'vitals.recorded',
  VITALS_CRITICAL_ALERT: 'vitals.critical_alert',
  PATIENT_READY_FOR_DOCTOR: 'patient.ready_for_doctor',
  CONSULTATION_STARTED: 'consultation.started',
  CONSULTATION_COMPLETED: 'consultation.completed',

  // Lab Events
  LAB_ORDER_CREATED: 'lab.order_created',
  LAB_SAMPLE_COLLECTED: 'lab.sample_collected',
  LAB_SAMPLE_REJECTED: 'lab.sample_rejected',
  LAB_RESULTS_READY: 'lab.results_ready',
  LAB_CRITICAL_ALERT: 'lab.critical_alert',

  // Pharmacy Events
  PRESCRIPTION_CREATED: 'prescription.created',
  PRESCRIPTION_VERIFIED: 'prescription.verified',
  MEDICATION_DISPENSED: 'medication.dispensed',
  PRESCRIPTION_CLARIFICATION_REQUESTED: 'prescription.clarification_requested',

  // Billing Events
  INVOICE_CREATED: 'invoice.created',
  PAYMENT_RECEIVED: 'payment.received',

  // Administrative Events
  STAFF_INVITED: 'staff.invited',
  ROLE_ASSIGNED: 'role.assigned',
  ESCALATION_TRIGGERED: 'escalation.triggered',
} as const;

type WorkflowEventType = (typeof WORKFLOW_EVENT_TYPES)[keyof typeof WORKFLOW_EVENT_TYPES];

export interface WorkflowEvent {
  type: string;
  sourceRole?: UserRole;
  patientId?: string;
  data: Record<string, any>;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
}

export interface HandoffOutcome {
  /** How many people have a notice now. 0 means nobody was told. */
  told: number;
  /** No doctor could get this critical notice, so the administrators have it instead. */
  onlyAdmins?: true;
}

const TIME_LIMIT_MS = 8_000;
/** The same step is often reported twice, by the hook that saved it and by the screen. */
const SAME_EVENT_MS = 2 * 60_000;

interface Facts {
  patient: string;
  test: string;
  data: Record<string, any>;
  patientId?: string;
}

interface Handoff {
  /** Who acts next. Everyone active in this role is told when no named person is known. */
  role: UserRole;
  /** The one person this belongs to, as a profile id or a user id. */
  person?: (event: WorkflowEvent, order: LabOrder | null) => Promise<string | null | undefined>;
  title: (facts: Facts) => string;
  message: (facts: Facts) => string;
  link: (facts: Facts) => string;
  type: 'task' | 'alert' | 'lab_results' | 'invoice';
  category: 'clinical' | 'billing' | 'administrative';
  priority: 'normal' | 'high' | 'urgent';
  /**
   * Someone must act now. The named person is told alone only when they have the role and
   * are not the sender; otherwise everyone in the role is told, and the admins when nobody is.
   */
  critical?: boolean;
  /** Each record gets its own notice (a result). Without it: one notice per patient. */
  recordId?: (data: Record<string, any>) => string | undefined;
  /** Events that ask for the same thing share one notice. */
  group?: string;
  /** Also gives the named person a task with this title. */
  task?: (facts: Facts) => string;
}

interface LabOrder {
  ordered_by: string | null;
  test_name: string | null;
}

const labOrderId = (data: Record<string, any>): string | undefined =>
  data.labOrderId ?? data.orderId ?? undefined;

/** Empty for a date that cannot be read: the notice still goes out. */
const dayOf = (date: unknown): string => {
  const day = typeof date === 'string' ? parseISO(date) : null;
  return day && isValid(day) ? format(day, 'EEE d MMM yyyy') : '';
};

const because = (reason: unknown) => (reason ? ` Reason: ${String(reason)}` : '');

/** One entry per event. `null`: nobody has to act, so nobody is told. */
const HANDOFFS: Record<WorkflowEventType, Handoff | null> = {
  [WORKFLOW_EVENT_TYPES.PATIENT_CHECKED_IN]: {
    role: 'nurse',
    title: ({ patient }) => `${patient} has checked in`,
    message: ({ data }) =>
      `${data.queueNumber ? `Queue number ${data.queueNumber}. ` : ''}${
        data.isolationRequired ? 'Isolation needed. ' : ''
      }Record vitals and get the patient ready.`,
    link: () => '/queue',
    type: 'task',
    category: 'clinical',
    priority: 'normal',
  },
  [WORKFLOW_EVENT_TYPES.VITALS_RECORDED]: null,
  [WORKFLOW_EVENT_TYPES.VITALS_CRITICAL_ALERT]: {
    role: 'doctor',
    person: (event) => doctorOf(event),
    title: ({ patient }) => `Critical vitals: ${patient}`,
    message: ({ data }) => `${data.summary ? `${data.summary}. ` : ''}See the patient now.`,
    link: ({ patientId }) => (patientId ? `/patients/${patientId}` : '/queue'),
    type: 'alert',
    category: 'clinical',
    priority: 'urgent',
    critical: true,
    recordId: (data) => data.vitalSignsId ?? data.summary,
  },
  [WORKFLOW_EVENT_TYPES.PATIENT_READY_FOR_DOCTOR]: {
    role: 'doctor',
    person: (event) => doctorOf(event),
    title: ({ patient }) => `${patient} is ready for you`,
    message: ({ data }) =>
      `${data.queueNumber ? `Queue number ${data.queueNumber}. ` : ''}The nurse has finished preparing the patient.`,
    link: ({ data }) => (data.consultationId ? `/consultations/${data.consultationId}` : '/queue'),
    type: 'task',
    category: 'clinical',
    priority: 'normal',
  },
  [WORKFLOW_EVENT_TYPES.CONSULTATION_STARTED]: null,
  [WORKFLOW_EVENT_TYPES.CONSULTATION_COMPLETED]: {
    role: 'receptionist',
    title: ({ patient }) => `${patient} has seen the doctor`,
    message: ({ data }) => {
      const day = dayOf(data.followUpDate);
      return day ? `Prepare the bill. Book the follow-up for ${day}.` : 'Prepare the bill.';
    },
    link: () => '/billing',
    type: 'task',
    category: 'billing',
    priority: 'normal',
    group: 'bill',
  },
  [WORKFLOW_EVENT_TYPES.LAB_ORDER_CREATED]: {
    role: 'lab_technician',
    title: ({ patient }) => `Lab tests ordered for ${patient}`,
    message: () => 'Collect the sample, or start the test if it is already here.',
    link: () => '/laboratory',
    type: 'task',
    category: 'clinical',
    priority: 'normal',
  },
  [WORKFLOW_EVENT_TYPES.LAB_SAMPLE_COLLECTED]: {
    role: 'lab_technician',
    title: ({ patient }) => `Sample collected from ${patient}`,
    message: ({ test }) => `Ready to run: ${test}.`,
    link: () => '/laboratory',
    type: 'task',
    category: 'clinical',
    priority: 'normal',
    recordId: labOrderId,
  },
  [WORKFLOW_EVENT_TYPES.LAB_SAMPLE_REJECTED]: {
    role: 'nurse',
    title: ({ patient }) => `New sample needed from ${patient}`,
    message: ({ test, data }) =>
      `The lab could not use it: ${test}.${because(data.rejectionReason)}`,
    link: () => '/laboratory',
    type: 'task',
    category: 'clinical',
    priority: 'high',
    recordId: labOrderId,
  },
  [WORKFLOW_EVENT_TYPES.LAB_RESULTS_READY]: {
    role: 'doctor',
    person: async ({ data }, order) => data.orderedByUserId ?? data.orderedBy ?? order?.ordered_by,
    title: ({ patient }) => `Result ready for ${patient}`,
    message: ({ test }) => `${test} is ready to review.`,
    link: ({ patientId }) => (patientId ? `/patients/${patientId}` : '/laboratory'),
    type: 'lab_results',
    category: 'clinical',
    priority: 'normal',
    recordId: labOrderId,
    task: ({ patient, test }) => `Review ${test} for ${patient}`,
  },
  [WORKFLOW_EVENT_TYPES.LAB_CRITICAL_ALERT]: {
    role: 'doctor',
    person: async ({ data }, order) => data.orderedByUserId ?? data.orderedBy ?? order?.ordered_by,
    title: ({ patient }) => `Critical result: ${patient}`,
    message: ({ test, data }) =>
      `${test}${data.criticalSummary ? `: ${data.criticalSummary}` : ''}. Act on it now.`,
    link: ({ patientId }) => (patientId ? `/patients/${patientId}` : '/laboratory'),
    type: 'alert',
    category: 'clinical',
    priority: 'urgent',
    critical: true,
    recordId: labOrderId,
  },
  [WORKFLOW_EVENT_TYPES.PRESCRIPTION_CREATED]: {
    role: 'pharmacist',
    title: ({ patient }) => `Prescription for ${patient}`,
    message: () => 'Check it and get the medicines ready.',
    link: () => '/pharmacy',
    type: 'task',
    category: 'clinical',
    priority: 'normal',
  },
  [WORKFLOW_EVENT_TYPES.PRESCRIPTION_VERIFIED]: null,
  [WORKFLOW_EVENT_TYPES.MEDICATION_DISPENSED]: null,
  [WORKFLOW_EVENT_TYPES.PRESCRIPTION_CLARIFICATION_REQUESTED]: {
    role: 'doctor',
    person: async ({ data }) => data.prescriberId ?? (await prescriberOf(data.prescriptionId)),
    title: ({ patient }) => `The pharmacist has a question about ${patient}`,
    message: ({ data }) => String(data.reason || 'Open the prescription to answer.'),
    link: () => '/dashboard',
    type: 'task',
    category: 'clinical',
    priority: 'high',
    recordId: (data) => `${data.prescriptionId ?? ''}:${data.reason ?? ''}`,
    task: ({ patient }) => `Answer the pharmacist about ${patient}`,
  },
  [WORKFLOW_EVENT_TYPES.INVOICE_CREATED]: {
    role: 'receptionist',
    title: ({ patient }) => `Bill ready for ${patient}`,
    message: ({ data }) =>
      `${data.invoiceNumber ? `Invoice ${data.invoiceNumber}. ` : ''}Collect the payment.`,
    link: () => '/billing',
    type: 'invoice',
    category: 'billing',
    priority: 'normal',
    group: 'bill',
  },
  [WORKFLOW_EVENT_TYPES.PAYMENT_RECEIVED]: null,
  [WORKFLOW_EVENT_TYPES.STAFF_INVITED]: null,
  [WORKFLOW_EVENT_TYPES.ROLE_ASSIGNED]: null,
  [WORKFLOW_EVENT_TYPES.ESCALATION_TRIGGERED]: {
    role: 'admin',
    title: ({ patient }) => `Help needed: ${patient}`,
    message: ({ data }) => String(data.reason || 'A member of staff has asked for help.'),
    link: () => '/integration/workflow',
    type: 'alert',
    category: 'administrative',
    priority: 'high',
    recordId: (data) => data.reason,
  },
};

/** The doctor this visit belongs to: named by the caller, then the queue, then the open consultation. */
async function doctorOf({ data, patientId }: WorkflowEvent): Promise<string | null> {
  if (data.doctorId) return data.doctorId;
  if (!patientId) return null;
  const { data: entry } = await supabase
    .from('patient_queue')
    .select('assigned_to')
    .eq('patient_id', patientId)
    .not('assigned_to', 'is', null)
    .in('status', ['waiting', 'called', 'in_prep', 'in_service'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (entry?.assigned_to) return entry.assigned_to;
  const { data: visit } = await supabase
    .from('consultations')
    .select('doctor_id')
    .eq('patient_id', patientId)
    .neq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return visit?.doctor_id ?? null;
}

async function prescriberOf(prescriptionId?: string): Promise<string | null> {
  if (!prescriptionId) return null;
  const { data } = await supabase
    .from('prescriptions')
    .select('prescribed_by')
    .eq('id', prescriptionId)
    .maybeSingle();
  return data?.prescribed_by ?? null;
}

/** A fact that only makes the notice clearer must not stop it. */
const orNothing = async <T>(read: PromiseLike<T> | undefined): Promise<T | null> => {
  try {
    return (await read) ?? null;
  } catch {
    return null;
  }
};

interface Person {
  id: string;
  user_id: string;
}

const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]+$/.test(value);

/** Columns hold a profile id in some tables and a user id in others, so both are tried. */
async function findPerson(hospitalId: string, id: unknown): Promise<Person | null> {
  if (!isId(id)) return null;
  const { data } = await supabase
    .from('profiles')
    .select('id, user_id')
    .eq('hospital_id', hospitalId)
    .eq('is_active', true)
    .or(`id.eq.${id},user_id.eq.${id}`)
    .limit(1);
  return data?.[0] ?? null;
}

async function activeStaff(hospitalId: string, role: UserRole): Promise<Person[]> {
  const { data: roles, error } = await supabase
    .from('user_roles')
    .select('user_id')
    .eq('hospital_id', hospitalId)
    .eq('role', role);
  if (error) throw error;
  const userIds = [...new Set((roles ?? []).map((row) => row.user_id))];
  if (userIds.length === 0) return [];
  const { data: people, error: peopleError } = await supabase
    .from('profiles')
    .select('id, user_id')
    .eq('hospital_id', hospitalId)
    .eq('is_active', true)
    .in('user_id', userIds);
  if (peopleError) throw peopleError;
  return people ?? [];
}

interface Sender {
  hospitalId: string;
  userId: string;
  profileId?: string;
  role: UserRole | null;
}

/**
 * A critical notice may go to one person only when that person can act on it:
 * somebody else than the sender, with the role the notice is for. Null means:
 * tell everybody with that role. If the roles cannot be read, the named person
 * is still told, because one notice is better than none.
 */
async function whoCanAct(
  named: Person | null,
  role: UserRole,
  sender: Sender
): Promise<Person | null> {
  if (!named || named.user_id === sender.userId) return null;
  const team = await orNothing(activeStaff(sender.hospitalId, role));
  return !team || team.some((one) => one.user_id === named.user_id) ? named : null;
}

async function send(
  event: WorkflowEvent,
  handoff: Handoff,
  sender: Sender
): Promise<HandoffOutcome> {
  const { data, patientId } = event;
  const orderId = labOrderId(data);
  const needsOrder = handoff.recordId === labOrderId && isId(orderId);

  const [patientRead, orderRead] = await Promise.all([
    data.patientName || !patientId
      ? null
      : orNothing(
          supabase
            .from('patients')
            .select('first_name, last_name')
            .eq('id', patientId)
            .maybeSingle()
        ),
    needsOrder
      ? orNothing(
          supabase
            .from('lab_orders')
            .select('ordered_by, test_name')
            .eq('id', orderId)
            .maybeSingle()
        )
      : null,
  ]);
  const order = orderRead?.data ?? null;
  const name =
    data.patientName ??
    [patientRead?.data?.first_name, patientRead?.data?.last_name].filter(Boolean).join(' ');
  const facts: Facts = {
    patient: name || 'a patient',
    test: data.testName ?? order?.test_name ?? 'A lab test',
    data,
    patientId,
  };

  const personId = await orNothing(handoff.person?.(event, order));
  const named = await orNothing(findPerson(sender.hospitalId, personId));
  const person = handoff.critical ? await whoCanAct(named, handoff.role, sender) : named;

  let people: Person[];
  let onlyAdmins = false;
  if (person) {
    people = [person];
  } else if (sender.role === handoff.role && !handoff.critical) {
    // The team that acts next is the team that did this step: it knows.
    people = [];
  } else {
    people = await activeStaff(sender.hospitalId, handoff.role);
    if (handoff.critical && people.every((one) => one.user_id === sender.userId)) {
      people = await activeStaff(sender.hospitalId, 'admin');
      onlyAdmins = true;
    }
  }
  people = people.filter((one) => one.user_id !== sender.userId);
  if (people.length === 0) return { told: 0 };

  const priority = event.priority === 'urgent' ? 'urgent' : handoff.priority;
  const title = handoff.title(facts);
  const message = handoff.message(facts);
  const notices: TablesInsert<'notifications'>[] = people.map((one) => ({
    hospital_id: sender.hospitalId,
    recipient_id: one.user_id,
    sender_id: sender.userId,
    type: handoff.type,
    category: handoff.category,
    priority,
    title: title.charAt(0).toUpperCase() + title.slice(1),
    message,
    action_url: handoff.link(facts),
    metadata: {
      event: event.type,
      patient_id: patientId ?? null,
      record_id: handoff.recordId?.(data) ?? null,
    },
  }));
  const { error } = await supabase.from('notifications').insert(notices);
  if (error) throw error;

  if (handoff.task && person) {
    const task: TablesInsert<'task_assignments'> = {
      hospital_id: sender.hospitalId,
      title: handoff.task(facts),
      description: message,
      task_type: event.type,
      patient_id: patientId ?? null,
      assigned_to: person.id,
      assigned_by: sender.profileId ?? null,
      priority,
      status: 'pending',
    };
    const { error: taskError } = await supabase.from('task_assignments').insert(task);
    // The person has the notice, so they were told. The missing task is only logged.
    if (taskError) {
      console.error('Hand-off task was not saved:', sanitizeLogMessage(taskError.message));
    }
  }
  return { told: notices.length, ...(onlyAdmins && { onlyAdmins }) };
}

const recent = new Map<string, { at: number; outcome: Promise<HandoffOutcome> }>();

/** For tests: forget which hand-offs were just sent. */
export const forgetRecentHandoffs = () => recent.clear();

function keyOf(event: WorkflowEvent, handoff: Handoff, hospitalId: string): string {
  const record = handoff.recordId?.(event.data);
  return [
    hospitalId,
    handoff.group ?? event.type,
    event.patientId,
    // An urgent order after a routine one is news. A result is one record either way.
    handoff.recordId ? record : event.priority === 'urgent',
  ].join('|');
}

function handOff(event: WorkflowEvent, sender: Sender): Promise<HandoffOutcome> {
  const handoff = HANDOFFS[event.type as WorkflowEventType];
  if (!handoff) return Promise.resolve({ told: 0 });

  const now = Date.now();
  for (const [key, { at }] of recent) if (now - at > SAME_EVENT_MS) recent.delete(key);
  const key = keyOf(event, handoff, sender.hospitalId);
  const earlier = recent.get(key);
  if (earlier) return earlier.outcome;

  const outcome = send(event, handoff, sender).then(
    (result) => {
      if (result.told === 0) recent.delete(key);
      return result;
    },
    (error: unknown) => {
      recent.delete(key);
      const message =
        (error as { message?: string } | null)?.message ?? 'the notice could not be saved';
      console.error(`Hand-off notice failed (${event.type}):`, sanitizeLogMessage(message));
      return { told: 0 };
    }
  );
  recent.set(key, { at: now, outcome });
  return outcome;
}

export function useWorkflowOrchestrator() {
  const { hospital, profile, primaryRole } = useAuth();
  const queryClient = useQueryClient();
  const hospitalId = hospital?.id;
  const userId = profile?.user_id;
  const profileId = profile?.id;

  const triggerWorkflow = useCallback(
    async (event: WorkflowEvent): Promise<HandoffOutcome> => {
      if (!hospitalId || !userId) return { told: 0 };
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const outcome = await Promise.race([
          handOff(
            { ...event, data: event.data ?? {} },
            { hospitalId, userId, profileId, role: primaryRole ?? null }
          ),
          new Promise<HandoffOutcome>((resolve) => {
            timer = setTimeout(() => resolve({ told: 0 }), TIME_LIMIT_MS);
          }),
        ]);
        if (outcome.told > 0) void queryClient.invalidateQueries({ queryKey: ['my-tasks'] });
        return outcome;
      } catch (error) {
        console.error(
          'Hand-off notice failed:',
          sanitizeLogMessage(error instanceof Error ? error.message : 'Unknown error')
        );
        return { told: 0 };
      } finally {
        clearTimeout(timer);
      }
    },
    [hospitalId, userId, profileId, primaryRole, queryClient]
  );

  return { triggerWorkflow };
}
