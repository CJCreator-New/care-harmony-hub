import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { addDays, format, startOfDay } from 'date-fns';

import { useActivityLog } from '@/hooks/useActivityLog';
import type { Consultation } from '@/hooks/useConsultations';
import { useCreateLabOrder } from '@/hooks/useLabOrders';
import { queueDayStart } from '@/hooks/useQueue';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { supabase } from '@/integrations/supabase/client';
import type { Enums } from '@/integrations/supabase/types';
import { useCreatePrescription } from '@/lib/hooks/pharmacy';
import {
  buildPrescriptionSafetyColumns,
  overrideSummary,
  type SafetyClearanceReceipt,
  type UseOrderSafetyReturn,
} from '@/modules/order-safety';
import {
  finishVisit,
  isSentPrescription,
  type FinishResult,
  type LabOrderDraft,
  type PrescriptionDraft,
  type SentOrders,
  type VisitOrders,
} from './finishVisit';
import type { VisitNote } from './useVisitDraft';

export type FinishOutcome = FinishResult & {
  /** Steps after the note was closed that somebody has to finish by hand. */
  followUps: string[];
};

/** The database knows its own five levels, and refuses "routine" and "stat". */
const LAB_PRIORITY: Record<string, Enums<'priority_level'>> = {
  stat: 'emergency',
  urgent: 'urgent',
  routine: 'normal',
};

interface FinishVisitOptions {
  consultation: Consultation | null | undefined;
  visit: VisitNote;
  /** The check of the medicines that have not been sent yet. */
  orderSafety: UseOrderSafetyReturn;
}

/** The orders of this visit that the hospital already has. */
async function findSent(consultationId: string) {
  const [labs, prescriptions] = await Promise.all([
    supabase
      .from('lab_orders')
      .select('id, test_name, priority')
      .eq('consultation_id', consultationId)
      .neq('status', 'cancelled'),
    supabase
      .from('prescriptions')
      .select(
        'id, prescription_items(medication_id, medication_name, dosage, frequency, duration, quantity, instructions)'
      )
      .eq('consultation_id', consultationId)
      .neq('status', 'cancelled'),
  ]);
  if (labs.error) throw labs.error;
  if (prescriptions.error) throw prescriptions.error;
  return {
    labOrders: labs.data ?? [],
    prescriptions: (prescriptions.data ?? [])
      .map(({ id, prescription_items }) => ({
        id,
        medicines: prescription_items ?? [],
      }))
      .filter(({ medicines }) => medicines.length > 0),
  } satisfies SentOrders;
}

/** Takes back a prescription that nobody at the pharmacy has started on. */
async function withdrawPrescription(id: string) {
  const { data, error } = await supabase
    .from('prescriptions')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .eq('status', 'pending')
    .select('id');
  if (error) throw error;
  if (!data?.length)
    throw new Error(
      'The pharmacy has started on an earlier version. Phone them, or put the details back as they were.'
    );
}

/** What the hospital has from this visit and the note does not say. Somebody has to phone. */
async function notInNote(consultationId: string, orders: VisitOrders) {
  const sent = await findSent(consultationId).catch(() => null);
  if (!sent) return ['Could not check the orders once more. Look at them in the patient record.'];
  const known = new Set(orders.prescriptions.map((item) => item.prescriptionId));
  return [
    ...sent.prescriptions
      .filter(({ id }) => !known.has(id))
      .map(
        ({ medicines }) =>
          `The pharmacy also has ${medicines.map((item) => item.medication_name).join(', ')} from this visit, which is not in your note. Phone the pharmacy.`
      ),
    ...sent.labOrders
      .filter(({ id }) => !orders.lab_orders.some((order) => order.labOrderId === id))
      .map(
        ({ test_name }) =>
          `The laboratory also has ${test_name} from this visit, which is not in your note. Phone the laboratory.`
      ),
    ...orders.lab_orders.flatMap((order) => {
      const saved = sent.labOrders.find(({ id }) => id === order.labOrderId);
      const wanted = LAB_PRIORITY[order.priority] ?? 'normal';
      return saved?.priority && saved.priority !== wanted
        ? [
            `The laboratory has ${order.test} as ${saved.priority}, not ${wanted}. Phone the laboratory.`,
          ]
        : [];
    }),
  ];
}

/** Sends the orders, closes the note, then lets everybody else know. See `finishVisit`. */
export function useFinishVisit({ consultation, visit, orderSafety }: FinishVisitOptions) {
  const queryClient = useQueryClient();
  const { mutateAsync: createLabOrder } = useCreateLabOrder();
  const { mutateAsync: createPrescription } = useCreatePrescription();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const { logActivity } = useActivityLog();
  const [isFinishing, setIsFinishing] = useState(false);
  const [outcome, setOutcome] = useState<FinishOutcome | null>(null);
  const running = useRef(false);

  const sendLabOrder = async (visitOf: Consultation, order: LabOrderDraft) => {
    const created = await createLabOrder({
      hospital_id: visitOf.hospital_id,
      patient_id: visitOf.patient_id,
      consultation_id: visitOf.id,
      ordered_by: visitOf.doctor_id,
      test_name: order.test,
      priority: LAB_PRIORITY[order.priority] ?? 'normal',
      status: 'pending',
      result_notes: order.notes || visit.draft.handoff_notes || null,
    });
    return created.id;
  };

  const sendPrescription = async (
    visitOf: Consultation,
    items: PrescriptionDraft[],
    receipt: SafetyClearanceReceipt | null
  ) => {
    const overrides = receipt?.overridesApplied ?? [];
    const created = await createPrescription({
      patientId: visitOf.patient_id,
      consultationId: visitOf.id,
      items: items.map((item) => ({
        medication_id: item.medication_id ?? null,
        medication_name: item.medication_name,
        dosage: item.dosage,
        frequency: item.frequency,
        duration: item.duration,
        quantity: item.quantity ?? null,
        instructions: item.instructions || undefined,
      })),
      notes:
        [visit.draft.handoff_notes, overrideSummary(orderSafety.findings, overrides)]
          .filter(Boolean)
          .join('\n') || undefined,
      safety: buildPrescriptionSafetyColumns(orderSafety.findings, receipt),
    });
    if (overrides.length > 0) {
      await logActivity({
        actionType: 'prescription_breakglass_override',
        entityType: 'prescription',
        entityId: created.id,
        details: {
          overrides: overrides.map((o) => ({ finding: o.findingCode, reason: o.overrideReason })),
          safety_receipt_id: receipt?.receiptId,
          safety_audit_log_id: receipt?.auditLogId,
          doctor_id: visitOf.doctor_id,
          patient_id: visitOf.patient_id,
        },
      });
    }
    return created.id;
  };

  /** What follows a closed note. A step that fails is named, because the note is closed already. */
  const afterClosing = async (visitOf: Consultation, orders: FinishResult['orders']) => {
    const followUps: string[] = [];
    const now = new Date();
    const patientName = `${visitOf.patient?.first_name ?? ''} ${visitOf.patient?.last_name ?? ''}`;

    const queue = await supabase
      .from('patient_queue')
      .update({ status: 'completed', service_end_time: now.toISOString() })
      .eq('hospital_id', visitOf.hospital_id)
      .eq('patient_id', visitOf.patient_id)
      .gte('created_at', queueDayStart(now))
      .in('status', ['waiting', 'called', 'in_prep', 'in_service']);
    if (queue.error) followUps.push('The queue still shows this patient. Close the entry there.');

    // Only the appointment this visit was for. Without one, today's is the visit's; a later
    // booking stays open.
    const close = supabase
      .from('appointments')
      .update({ status: 'completed' })
      .eq('hospital_id', visitOf.hospital_id);
    const appointment = await (visitOf.appointment_id
      ? close
          .eq('id', visitOf.appointment_id)
          .in('status', ['scheduled', 'checked_in', 'in_progress'])
      : close
          .eq('patient_id', visitOf.patient_id)
          .eq('scheduled_date', format(now, 'yyyy-MM-dd'))
          .in('status', ['checked_in', 'in_progress']));
    if (appointment.error) {
      followUps.push('The appointment still shows as open. Close it in Appointments.');
    }

    const reminder = {
      hospital_id: visitOf.hospital_id,
      patient_id: visitOf.patient_id,
      assigned_to: visitOf.doctor_id,
      assigned_by: visitOf.doctor_id,
      status: 'pending',
      priority: 'normal',
    };
    const { follow_up_date, follow_up_notes, referrals } = visit.draft;
    const reminders = [
      ...(follow_up_date
        ? [
            {
              ...reminder,
              title: `Follow-up: ${patientName}`,
              description: follow_up_notes || 'Planned at the last visit.',
              due_date: startOfDay(new Date(`${follow_up_date}T00:00`)).toISOString(),
              task_type: 'follow_up',
            },
          ]
        : []),
      ...(referrals.length > 0
        ? [
            {
              ...reminder,
              title: `Follow up the referral of ${patientName}`,
              description: referrals
                .map(({ specialty, reason }) => [specialty, reason].filter(Boolean).join(': '))
                .join('\n'),
              due_date: addDays(startOfDay(now), 7).toISOString(),
              task_type: 'referral_followup',
            },
          ]
        : []),
    ];
    if (reminders.length > 0) {
      const { error } = await supabase.from('task_assignments').insert(reminders);
      if (error) followUps.push('No reminder was made for the follow-up. Note it yourself.');
    }

    const { told } = await triggerWorkflow({
      type: WORKFLOW_EVENT_TYPES.CONSULTATION_COMPLETED,
      sourceRole: 'doctor',
      patientId: visitOf.patient_id,
      data: {
        patientName,
        consultationId: visitOf.id,
        prescriptionCount: orders.prescriptions.length,
        labOrderCount: orders.lab_orders.length,
        followUpDate: follow_up_date || null,
      },
    });
    if (told === 0) {
      followUps.push('The front desk was not told. Send the patient there for the bill.');
    }

    await logActivity({
      actionType: 'consultation_complete',
      entityType: 'consultation',
      entityId: visitOf.id,
      details: { patient_id: visitOf.patient_id, doctor_id: visitOf.doctor_id },
    });
    for (const queryKey of [['queue'], ['appointments'], ['doctor-stats'], ['enhanced-tasks']]) {
      void queryClient.invalidateQueries({ queryKey });
    }
    return followUps;
  };

  const finish = async () => {
    // A double click or a shortcut must not send the orders twice.
    if (!consultation || running.current) return;
    running.current = true;
    setIsFinishing(true);
    setOutcome(null);
    try {
      const { draft } = visit;
      const unsent = draft.prescriptions.filter((item) => !isSentPrescription(item));
      let receipt: SafetyClearanceReceipt | null = null;
      if (unsent.length > 0) {
        try {
          // Checks again, validates every override and writes the audit entry. Fails closed.
          receipt = await orderSafety.clearAndSign('DOCTOR_PRESCRIBE');
        } catch (error) {
          setOutcome({
            done: false,
            orders: { prescriptions: draft.prescriptions, lab_orders: draft.lab_orders },
            saved: [],
            notSaved: [
              {
                what: unsent.map((item) => item.medication_name).join(', '),
                why: `Medicine safety check: ${(error as Error).message}`,
              },
            ],
            followUps: [],
          });
          return;
        }
      }

      const result = await finishVisit(
        { prescriptions: draft.prescriptions, lab_orders: draft.lab_orders },
        {
          findSent: () => findSent(consultation.id),
          sendLabOrder: (order) => sendLabOrder(consultation, order),
          sendPrescription: (items) => sendPrescription(consultation, items, receipt),
          withdrawPrescription,
          keepOrders: (orders) => {
            visit.update('prescriptions', orders.prescriptions);
            visit.update('lab_orders', orders.lab_orders);
            return visit.save();
          },
          close: (orders) =>
            visit.save({
              ...orders,
              status: 'completed',
              current_step: 5,
              completed_at: new Date().toISOString(),
              started_at: consultation.started_at || new Date().toISOString(),
              final_diagnosis: draft.diagnoses.length
                ? draft.diagnoses.map((d) =>
                    d.icd_code ? `[${d.icd_code}] ${d.description}` : d.description
                  )
                : draft.final_diagnosis,
              pharmacy_notified: orders.prescriptions.length > 0,
              lab_notified: orders.lab_orders.length > 0,
            }),
        }
      );
      setOutcome({
        ...result,
        followUps: result.done
          ? [
              ...(await notInNote(consultation.id, result.orders)),
              ...(await afterClosing(consultation, result.orders)),
            ]
          : [],
      });
    } finally {
      running.current = false;
      setIsFinishing(false);
    }
  };

  /** Sends one test before the visit is finished, so that the patient can give the sample now. */
  const sendTest = async (order: LabOrderDraft) => {
    if (!consultation || running.current) return;
    running.current = true;
    setIsFinishing(true);
    try {
      const labOrderId = await sendLabOrder(consultation, order);
      visit.update('lab_orders', (now) =>
        now.map((one) => (one === order ? { ...one, isSubmitted: true, labOrderId } : one))
      );
      await visit.save();
    } catch {
      // Each hook has said what was not saved. A test that went out without its mark is found
      // again when the visit is finished.
    } finally {
      running.current = false;
      setIsFinishing(false);
    }
  };

  return { finish, sendTest, isFinishing, outcome };
}
