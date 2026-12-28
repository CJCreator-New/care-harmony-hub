import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { startOfDay } from 'date-fns';

import {
  COLLECTED_STATUSES,
  IMAGING_CATEGORY,
  OPEN_STATUSES,
  byWhatToDoFirst,
  categoryFor,
  collectionUpdate,
  needsReadBack,
  readBackUpdate,
  rejectionUpdate,
  resultUpdate,
  type EnteredResult,
  type LabOrder,
  type LabOrderUpdate,
  type ReadBack,
  type Rejection,
} from '@/components/lab/labOrder';
import { fullName } from '@/components/patients/patientFormat';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useClinicalMetrics } from '@/hooks/useClinicalMetrics';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import { hasPermission } from '@/lib/permissions';
import {
  acknowledgeCriticalLabAlert,
  buildCriticalLabCheckPayload,
  matchLabPanel,
  runCriticalLabCheck,
  shouldRunServerCriticalCheck,
  type AcknowledgeOutcome,
  type CriticalLabCheckOutcome,
} from '@/modules/critical-lab-escalation';
import { sanitizePostgrestFilterValue } from '@/utils/sanitize';

export type { LabOrder, LabOrderUpdate };
export type LabOrderInsert = TablesInsert<'lab_orders'>;

export interface OrderPatient {
  id: string;
  first_name: string;
  last_name: string;
  mrn: string;
  date_of_birth: string | null;
  gender: string | null;
}

export type LabOrderWithPatient = LabOrder & { patient: OrderPatient | null };

const WITH_PATIENT = '*, patient:patients(id, first_name, last_name, mrn, date_of_birth, gender)';
const NOT_IMAGING = `test_category.is.null,test_category.neq.${IMAGING_CATEGORY}`;
/** Far above what one hospital has open. If it is ever reached, the page says so. */
const OPEN_LIMIT = 500;
export const FINISHED_LIMIT = 50;
const REFRESH_MS = 30_000;

/** Every screen that shows an order reads under one of these keys. */
const ORDER_KEYS = ['lab-orders', 'critical-result-safeguard', 'waiting-orders'];

export function useRefreshOrders() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ORDER_KEYS) void queryClient.invalidateQueries({ queryKey: [key] });
  };
}

/** A test, a category, or a patient by name (words in any order) or MRN. */
async function searchFilter(hospitalId: string, search: string): Promise<string | null> {
  const term = sanitizePostgrestFilterValue(search);
  if (!term) return null;
  let patients = supabase.from('patients').select('id').eq('hospital_id', hospitalId);
  for (const word of term.split(/\s+/).slice(0, 4)) {
    patients = patients.or(
      `first_name.ilike.%${word}%,last_name.ilike.%${word}%,mrn.ilike.%${word}%`
    );
  }
  const { data, error } = await patients.limit(100);
  if (error) throw error;
  const ids = (data ?? []).map(({ id }) => id);
  return [
    `test_name.ilike.%${term}%`,
    `test_category.ilike.%${term}%`,
    ...(ids.length ? [`patient_id.in.(${ids.join(',')})`] : []),
  ].join(',');
}

export interface LabWorklist {
  /** Most pressing first over the whole list, not page by page. See `byWhatToDoFirst`. */
  orders: LabOrderWithPatient[];
  /** There are more open orders than were read. */
  openCut: boolean;
  /** Older finished orders exist that are not in the list. */
  finishedCut: boolean;
}

/**
 * Everything the laboratory has to do, and the newest finished orders. Critical results that
 * nobody has read back are always in it, imaging included, because the read-back is recorded here.
 */
export function useLabWorklist(search = '') {
  const { hospital } = useAuth();
  const term = search.trim();
  return useQuery({
    queryKey: ['lab-orders', 'worklist', hospital?.id, term],
    enabled: !!hospital?.id,
    refetchInterval: REFRESH_MS,
    queryFn: async (): Promise<LabWorklist> => {
      const filter = await searchFilter(hospital!.id, term);
      const orders = () => {
        const query = supabase
          .from('lab_orders')
          .select(WITH_PATIENT)
          .eq('hospital_id', hospital!.id);
        return filter ? query.or(filter) : query;
      };
      const [open, finished, critical] = await Promise.all([
        orders()
          .or(NOT_IMAGING)
          .in('status', OPEN_STATUSES)
          .order('priority', { ascending: false })
          .order('created_at', { ascending: true })
          .limit(OPEN_LIMIT),
        orders()
          .or(NOT_IMAGING)
          .in('status', ['completed', 'cancelled'])
          .order('updated_at', { ascending: false })
          .limit(FINISHED_LIMIT),
        orders()
          .eq('is_critical', true)
          .neq('status', 'cancelled')
          .order('updated_at', { ascending: false })
          .limit(200),
      ]);
      const failed = open.error ?? finished.error ?? critical.error;
      if (failed) throw failed;

      const rows = [
        ...(open.data ?? []),
        ...(finished.data ?? []),
        ...(critical.data ?? []).filter(needsReadBack),
      ] as LabOrderWithPatient[];
      return {
        orders: [...new Map(rows.map((order) => [order.id, order])).values()].sort(byWhatToDoFirst),
        openCut: (open.data ?? []).length === OPEN_LIMIT,
        finishedCut: (finished.data ?? []).length === FINISHED_LIMIT,
      };
    },
  });
}

/** One order, for a link that names it. Null when it does not exist or may not be seen. */
export function useLabOrder(id: string | null) {
  const { hospital } = useAuth();
  return useQuery({
    queryKey: ['lab-orders', 'one', hospital?.id, id],
    enabled: !!id && !!hospital?.id,
    queryFn: async (): Promise<LabOrderWithPatient | null> => {
      const { data, error } = await supabase
        .from('lab_orders')
        .select(WITH_PATIENT)
        .eq('hospital_id', hospital!.id)
        .eq('id', id!)
        .maybeSingle();
      if (error) throw error;
      return data as LabOrderWithPatient | null;
    },
  });
}

/** Counts for the whole laboratory. Imaging has its own page and is not counted. */
export function useLabOrderStats() {
  const { hospital } = useAuth();
  return useQuery({
    queryKey: ['lab-orders', 'stats', hospital?.id],
    enabled: !!hospital?.id,
    refetchInterval: REFRESH_MS,
    queryFn: async () => {
      const count = (statuses: string[]) =>
        supabase
          .from('lab_orders')
          .select('id', { count: 'exact', head: true })
          .eq('hospital_id', hospital!.id)
          .or(NOT_IMAGING)
          .in('status', statuses);
      const [pending, inProgress, completedToday] = await Promise.all([
        count(['pending']),
        count(COLLECTED_STATUSES),
        count(['completed']).gte('completed_at', startOfDay(new Date()).toISOString()),
      ]);
      const failed = pending.error ?? inProgress.error ?? completedToday.error;
      if (failed) throw failed;
      return {
        /** Samples to collect. */
        pending: pending.count ?? 0,
        /** Samples in the laboratory without a result. */
        inProgress: inProgress.count ?? 0,
        completedToday: completedToday.count ?? 0,
      };
    },
  });
}

export interface OrderingDoctor {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
}

/** `ordered_by` is a profile id. Some old rows hold a user id, so both are tried. */
async function readOrderingDoctor(id: string): Promise<OrderingDoctor | null> {
  if (!/^[\w-]+$/.test(id)) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, user_id, first_name, last_name, phone')
    .or(`id.eq.${id},user_id.eq.${id}`)
    .limit(1);
  if (error) throw error;
  return data?.[0] ?? null;
}

/** Who ordered the test, to name and to phone. */
export function useOrderingDoctor(orderedBy: string | null | undefined) {
  return useQuery({
    queryKey: ['ordering-doctor', orderedBy],
    enabled: !!orderedBy,
    staleTime: 5 * 60_000,
    queryFn: () => readOrderingDoctor(orderedBy!),
  });
}

/** Nothing was written: someone moved the order on, or this role may not change it. */
export class OrderNotChangedError extends Error {
  constructor() {
    super('The order was not changed');
  }
}

/** What to say next to the form when a step was not saved. What was typed stays there. */
export function whyNotSaved(error: unknown): string {
  if (error instanceof OrderNotChangedError)
    return 'Not saved. This order has changed since you opened it, or your role may not change it. Close this, look at the list and try again.';
  if ((error as { code?: string } | null)?.code === '42501')
    return 'Not saved. Your role may not change this order.';
  return 'Not saved. Check the connection and try again.';
}

/**
 * Moves one order on. Reads it first, so values that another screen saved in `results` are kept,
 * and writes only if the order is still at the step it was read at.
 */
export async function changeLabOrder(
  id: string,
  from: readonly string[],
  change: (current: LabOrder) => LabOrderUpdate
): Promise<LabOrder> {
  const { data: current, error } = await supabase
    .from('lab_orders')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!current || !from.includes(current.status)) throw new OrderNotChangedError();

  const { data: saved, error: writeError } = await supabase
    .from('lab_orders')
    .update(change(current))
    .eq('id', id)
    .eq('status', current.status)
    .select('*')
    .maybeSingle();
  if (writeError) throw writeError;
  // Row-level security refuses an update by changing nothing, without an error.
  if (!saved) throw new OrderNotChangedError();
  return saved;
}

/**
 * Writes any change to an order, whatever step it is at.
 * @deprecated Only LaboratoryPage and LabTechDashboard still use it. Use the steps below, which
 * check the step, keep what other screens saved and tell the right people. Then remove this.
 */
export function useUpdateLabOrder() {
  const refresh = useRefreshOrders();
  const { toast } = useToast();
  const { primaryRole } = useAuth();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: LabOrderUpdate }) => {
      if (!hasPermission(primaryRole, 'lab:write')) {
        throw new Error('You do not have permission to update lab orders');
      }
      const { data, error } = await supabase
        .from('lab_orders')
        .update(updates)
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new OrderNotChangedError();
      return data;
    },
    onSuccess: (saved, { updates }) => {
      toast({ title: 'Lab order updated' });
      if (updates.status === 'completed') {
        void triggerWorkflow({
          type: WORKFLOW_EVENT_TYPES.LAB_RESULTS_READY,
          patientId: saved.patient_id,
          data: { labOrderId: saved.id },
        });
      }
    },
    onError: (error) =>
      toast({ title: 'Lab order not changed', description: whyNotSaved(error), variant: 'destructive' }),
    onSettled: refresh,
  });
}

const invoke = (name: string, { body }: { body: unknown }) =>
  supabase.functions.invoke(name, { body: body as Record<string, unknown> });

export function useCollectSample() {
  const { profile } = useAuth();
  const refresh = useRefreshOrders();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  return useMutation({
    mutationFn: ({
      order,
      sample,
    }: {
      order: LabOrderWithPatient;
      sample: Parameters<typeof collectionUpdate>[1];
    }) =>
      changeLabOrder(order.id, ['pending'], (current) =>
        collectionUpdate(current, sample, { by: profile?.id ?? null })
      ),
    onSuccess: (saved) => {
      void triggerWorkflow({
        type: WORKFLOW_EVENT_TYPES.LAB_SAMPLE_COLLECTED,
        patientId: saved.patient_id,
        data: { labOrderId: saved.id, testName: saved.test_name },
      });
    },
    onSettled: refresh,
  });
}

export interface RejectionOutcome {
  order: LabOrder;
  nursesTold: number;
  doctorTold: boolean;
}

export function useRejectSample() {
  const { profile, hospital, user } = useAuth();
  const refresh = useRefreshOrders();
  const { triggerWorkflow } = useWorkflowOrchestrator();

  /** The hand-off for a rejected sample goes to the nurses. The doctor waits for this result too. */
  const tellDoctor = async (order: LabOrderWithPatient, rejection: Rejection) => {
    try {
      const doctor = await readOrderingDoctor(order.ordered_by);
      if (!doctor || !hospital?.id) return false;
      if (doctor.user_id === user?.id) return true;
      const notice: TablesInsert<'notifications'> = {
        hospital_id: hospital.id,
        recipient_id: doctor.user_id,
        sender_id: user?.id ?? null,
        type: 'alert',
        category: 'clinical',
        priority: 'high',
        title: `Sample rejected: ${order.patient ? fullName(order.patient) : 'a patient'}`,
        message: `${order.test_name}: ${rejection.reasonLabel}. ${
          rejection.redraw
            ? 'A new sample has been asked for, so the result will be late.'
            : 'The order is cancelled. Order the test again if you still need it.'
        }`,
        action_url: `/patients/${order.patient_id}`,
        metadata: {
          event: WORKFLOW_EVENT_TYPES.LAB_SAMPLE_REJECTED,
          patient_id: order.patient_id,
          record_id: order.id,
        },
      };
      const { error } = await supabase.from('notifications').insert(notice);
      return !error;
    } catch {
      return false;
    }
  };

  return useMutation({
    mutationFn: async ({
      order,
      rejection,
    }: {
      order: LabOrderWithPatient;
      rejection: Rejection;
    }): Promise<RejectionOutcome> => {
      const saved = await changeLabOrder(order.id, COLLECTED_STATUSES, (current) =>
        rejectionUpdate(current, rejection, { by: profile?.id ?? null })
      );
      const [doctorTold, nurses] = await Promise.all([
        tellDoctor(order, rejection),
        rejection.redraw
          ? triggerWorkflow({
              type: WORKFLOW_EVENT_TYPES.LAB_SAMPLE_REJECTED,
              patientId: order.patient_id,
              data: {
                labOrderId: order.id,
                testName: order.test_name,
                rejectionReason: rejection.reasonLabel,
              },
              priority: 'urgent',
            })
          : null,
      ]);
      return { order: saved, doctorTold, nursesTold: nurses?.told ?? 0 };
    },
    onSettled: refresh,
  });
}

export interface ResultOutcome {
  order: LabOrderWithPatient;
  /** Flagged here, or graded critical by the server. */
  isCritical: boolean;
  /** The ordering doctor has a notice. Known for critical results only. */
  doctorTold: boolean;
  /** Null when there was nothing for the server to check. */
  check: CriticalLabCheckOutcome | null;
}

export function useSaveLabResult() {
  const { profile } = useAuth();
  const refresh = useRefreshOrders();
  const { triggerWorkflow } = useWorkflowOrchestrator();

  return useMutation({
    mutationFn: async ({
      order,
      result,
    }: {
      order: LabOrderWithPatient;
      result: EnteredResult;
    }): Promise<ResultOutcome> => {
      let saved = await changeLabOrder(order.id, COLLECTED_STATUSES, (current) =>
        resultUpdate(current, result, { by: profile?.id ?? null })
      );

      // The server grades the values again with the hospital's own limits, and starts calling
      // the doctors one after the other when a value is critical.
      const payload = buildCriticalLabCheckPayload({
        labOrderId: order.id,
        panel: matchLabPanel(order.test_name),
        rawValues: result.rawValues,
        flaggedCritical: result.isCritical,
        notes: result.criticalSummary,
      });
      const check = shouldRunServerCriticalCheck(payload)
        ? await runCriticalLabCheck(invoke, payload)
        : null;
      const isCritical = result.isCritical || check?.kind === 'alert_created';

      const notice = triggerWorkflow({
        type: isCritical
          ? WORKFLOW_EVENT_TYPES.LAB_CRITICAL_ALERT
          : WORKFLOW_EVENT_TYPES.LAB_RESULTS_READY,
        patientId: order.patient_id,
        data: {
          labOrderId: order.id,
          testName: order.test_name,
          criticalSummary: result.criticalSummary,
        },
        priority: isCritical ? 'urgent' : 'normal',
      });
      // Nobody waits for the notice of an ordinary result. It is not mentioned on screen either.
      if (!isCritical) return { order: { ...order, ...saved }, isCritical, doctorTold: false, check };

      const serverTold = check?.kind === 'alert_created' && check.primaryNotified;
      const { told } = await notice;
      if (!result.isCritical || serverTold) {
        try {
          saved = await changeLabOrder(order.id, ['completed'], () => ({
            is_critical: true,
            ...(serverTold
              ? { critical_notified: true, critical_notified_at: new Date().toISOString() }
              : {}),
          }));
        } catch (error) {
          // The result is saved and the read-back is asked for next in any case.
          console.warn('Critical flags were not updated on the lab order', error);
        }
      }
      return {
        order: { ...order, ...saved },
        isCritical,
        doctorTold: told > 0 || serverTold,
        check,
      };
    },
    onSettled: refresh,
  });
}

export function useRecordReadBack() {
  const { profile } = useAuth();
  const refresh = useRefreshOrders();
  return useMutation({
    mutationFn: async ({
      order,
      readBack,
    }: {
      order: LabOrder;
      readBack: ReadBack;
    }): Promise<AcknowledgeOutcome> => {
      await changeLabOrder(order.id, [...OPEN_STATUSES, 'completed'], (current) =>
        readBackUpdate(current, readBack, { by: profile?.id ?? null })
      );
      // Only a laboratory result starts the automatic calls that this stops.
      if (order.test_category === IMAGING_CATEGORY) return { kind: 'no_open_alert' };
      return acknowledgeCriticalLabAlert(invoke, {
        labOrderId: order.id,
        notes: readBack.notes ?? undefined,
        readBack: {
          clinicianName: readBack.clinicianName,
          clinicianRole: readBack.clinicianRole,
          channel: readBack.communicationChannel,
          confirmed: true,
        },
      });
    },
    onSettled: refresh,
  });
}

export function useCreateLabOrder() {
  const refresh = useRefreshOrders();
  const { toast } = useToast();
  const { hospital, user, primaryRole } = useAuth();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const { recordOperation } = useClinicalMetrics();

  /** Whether orders get through at all, without anything about the patient. */
  const count = (outcome: 'success' | 'failure', orderId: string | null, code?: string) => {
    const event = `lab_order_dispatch_${outcome}`;
    void supabase.from('activity_logs').insert({
      user_id: user!.id,
      hospital_id: hospital?.id ?? null,
      action_type: `telemetry:${event}`,
      entity_type: 'lab_order',
      entity_id: orderId,
      details: { event, error_code: code, emitted_at: new Date().toISOString() },
    });
  };

  return useMutation({
    mutationFn: async (order: LabOrderInsert) => {
      if (!hasPermission(primaryRole, 'lab:write')) {
        throw new Error('You do not have permission to create lab orders');
      }
      return recordOperation(
        {
          workflowType: 'lab',
          operationName: 'CreateLabOrder',
          attributes: { patient_id: order.patient_id },
        },
        async () => {
          const { data, error } = await supabase
            .from('lab_orders')
            .insert([
              { ...order, test_category: order.test_category || categoryFor(order.test_name) },
            ])
            .select()
            .single();
          if (error) throw error;
          return data;
        }
      );
    },
    onSuccess: (data) => {
      refresh();
      // The notice sends people to the laboratory to take a sample. A scan has none.
      if (data.test_category !== IMAGING_CATEGORY) {
        void triggerWorkflow({
          type: WORKFLOW_EVENT_TYPES.LAB_ORDER_CREATED,
          sourceRole: 'doctor',
          patientId: data.patient_id,
          data: { labOrderId: data.id },
          priority: 'normal',
        });
      }
      count('success', data.id);
    },
    onError: (error: Error & { code?: string }) => {
      toast({
        title: 'Lab order not saved',
        description:
          error.code === '42501' ? 'Only a doctor can order a test.' : 'Nothing was sent. Try again.',
        variant: 'destructive',
      });
      count('failure', null, error.code ?? error.message);
    },
  });
}
