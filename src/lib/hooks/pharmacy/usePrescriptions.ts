import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { startOfDay } from 'date-fns';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { useAudit } from '@/hooks/useAudit';
import { useClinicalMetrics } from '@/hooks/useClinicalMetrics';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { supabase } from '@/integrations/supabase/client';
import type { Json, Tables } from '@/integrations/supabase/types';
import { appendToThread } from '@/lib/clinical/prescriptionThread';
import { hasPermission } from '@/lib/permissions';
import {
  ASKABLE_STATUSES,
  DispenseRefused,
  FINISHED_STATUSES,
  OPEN_STATUSES,
  asFreeText,
  dispensePrescription,
  statusInWords,
  type DispenseRequest,
} from '@/modules/prescription-dispensing';

export type PrescriptionItem = Tables<'prescription_items'>;

/** An allergy or interaction finding, as the order-safety check saved it. */
export interface SafetyFindingRecord {
  title?: string;
  detail?: string;
  override?: { reason?: string };
}

export type Prescription = Omit<
  Tables<'prescriptions'>,
  'allergy_alerts' | 'drug_interactions'
> & {
  allergy_alerts: SafetyFindingRecord[] | null;
  drug_interactions: SafetyFindingRecord[] | null;
  patient: { id: string; first_name: string; last_name: string; mrn: string } | null;
  prescriber: { id: string; first_name: string; last_name: string } | null;
  items: PrescriptionItem[];
};

const OPEN_LIMIT = 300;
const FINISHED_LIMIT = 50;

/** Every list that shows prescriptions or stock, here and on other screens. */
function refreshPharmacy(queryClient: QueryClient) {
  for (const key of [
    'prescriptions',
    'prescription-stats',
    'pending-prescriptions',
    'pharmacy-stats',
    'waiting-orders',
    'medications',
    'medication-stats',
  ])
    void queryClient.invalidateQueries({ queryKey: [key] });
}

/**
 * `open`: everything that still needs somebody, the longest waiting first, so that an old one is
 * never cut off by newer ones. `finished`: the last ones that were dispensed or cancelled.
 */
export function usePrescriptions(view: 'open' | 'finished' = 'open') {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['prescriptions', hospital?.id, view],
    enabled: !!hospital?.id,
    staleTime: 30_000,
    // Realtime brings new prescriptions at once. This is for when that connection is down.
    refetchInterval: view === 'open' ? 60_000 : false,
    queryFn: async () => {
      const isOpenView = view === 'open';
      const { data, error } = await supabase
        .from('prescriptions')
        .select(
          `*,
          patient:patients(id, first_name, last_name, mrn),
          prescriber:profiles!prescriptions_prescribed_by_fkey(id, first_name, last_name),
          items:prescription_items(*)`
        )
        .eq('hospital_id', hospital!.id)
        .in('status', [...(isOpenView ? OPEN_STATUSES : FINISHED_STATUSES)])
        .order(isOpenView ? 'created_at' : 'updated_at', { ascending: isOpenView })
        .limit(isOpenView ? OPEN_LIMIT : FINISHED_LIMIT);
      if (error) throw error;
      const all = data as unknown as Prescription[];
      return {
        // In a fixed order: the database returns the medicines in any order.
        rows: all
          .filter(({ items }) => items.length > 0)
          .map((one) => ({
            ...one,
            items: [...one.items].sort(
              (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
            ),
          })),
        /** Headers whose medicines were never saved. Not work, but somebody has to clear them. */
        empty: all.filter(({ items }) => items.length === 0),
        isCutOff: all.length === (isOpenView ? OPEN_LIMIT : FINISHED_LIMIT),
      };
    },
  });
}

export function usePrescriptionStats() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['prescription-stats', hospital?.id],
    enabled: !!hospital?.id,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      // With at least one medicine: a header without medicines is not work.
      const count = () =>
        supabase
          .from('prescriptions')
          .select('id, items:prescription_items!inner(id)', { count: 'exact', head: true })
          .eq('hospital_id', hospital!.id);
      const [toCheck, toDispense, dispensedToday] = await Promise.all([
        count().eq('status', 'pending'),
        count().in('status', ['verified', 'partially_dispensed']),
        count()
          .eq('status', 'dispensed')
          .gte('dispensed_at', startOfDay(new Date()).toISOString()),
      ]);
      // A failed count must surface as a query error, never as a valid zero.
      const failed = [toCheck, toDispense, dispensedToday].find((result) => result.error);
      if (failed?.error) throw failed.error;
      return {
        toCheck: toCheck.count ?? 0,
        toDispense: toDispense.count ?? 0,
        dispensedToday: dispensedToday.count ?? 0,
      };
    },
  });
}

export interface NewPrescriptionItem {
  medication_name: string;
  /** The hospital's own stock entry, when the medicine was picked from it. */
  medication_id?: string | null;
  dosage: string;
  frequency: string;
  duration: string;
  quantity?: number | null;
  instructions?: string | null;
}

/**
 * The header is written before the medicines. When the medicines are refused, the empty
 * header is closed, so that the pharmacy does not get a prescription with nothing on it.
 */
async function closeEmptyPrescription(prescriptionId: string, cause: { message: string }) {
  const { data, error } = await supabase
    .from('prescriptions')
    .update({ status: 'cancelled' })
    .eq('id', prescriptionId)
    .select('id');
  // Row-level security can filter an update out without an error: nothing comes back.
  if (error || !data?.length) {
    throw new Error(
      `${cause.message}. An empty prescription may be left behind (${prescriptionId}). Ask the pharmacy to cancel it.`
    );
  }
  throw new Error(cause.message);
}

export function useCreatePrescription() {
  const queryClient = useQueryClient();
  const { hospital, profile, primaryRole } = useAuth();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const { logActivity } = useAudit();
  const { recordOperation } = useClinicalMetrics();

  return useMutation({
    mutationFn: async ({
      patientId,
      consultationId,
      items,
      notes,
      safety,
    }: {
      patientId: string;
      consultationId?: string;
      items: NewPrescriptionItem[];
      notes?: string;
      /** Order-safety findings and overrides (order-safety module, buildPrescriptionSafetyColumns). */
      safety?: {
        allergy_alerts: unknown[];
        drug_interactions: unknown[];
        verification_required: boolean;
      };
    }) => {
      return recordOperation(
        {
          workflowType: 'prescription',
          operationName: 'CreatePrescription',
          attributes: { patient_id: patientId },
        },
        async () => {
          if (!hasPermission(primaryRole, 'prescriptions:write')) {
            throw new Error('You do not have permission to create prescriptions');
          }
          if (!hospital?.id || !profile?.id) throw new Error('No hospital/profile context');
          if (items.length === 0) throw new Error('Add at least one medicine');

          const { data: prescription, error: rxError } = await supabase
            .from('prescriptions')
            .insert({
              hospital_id: hospital.id,
              patient_id: patientId,
              consultation_id: consultationId,
              prescribed_by: profile.id,
              notes,
              status: 'pending',
              ...(safety
                ? {
                    allergy_alerts: safety.allergy_alerts as any,
                    drug_interactions: safety.drug_interactions as any,
                    verification_required: safety.verification_required,
                  }
                : {}),
            })
            .select()
            .single();

          if (rxError) throw rxError;

          // Not encrypted: `prescription_items` has no column for the ciphertext, and a
          // row that names one is refused.
          const { error: itemsError } = await supabase.from('prescription_items').insert(
            items.map((item) => ({
              hospital_id: hospital.id,
              prescription_id: prescription.id,
              medication_id: item.medication_id ?? null,
              medication_name: item.medication_name,
              dosage: item.dosage,
              frequency: item.frequency,
              duration: item.duration,
              quantity: item.quantity ?? null,
              instructions: item.instructions ?? null,
            }))
          );

          if (itemsError) await closeEmptyPrescription(prescription.id, itemsError);

          return prescription;
        }
      );
    },
    onSuccess: (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
      queryClient.invalidateQueries({ queryKey: ['prescription-stats'] });
      toast.success('Prescription created successfully');
      // F3.2 — HIPAA §164.312(b): audit log for prescription create
      void logActivity({
        actionType: 'PRESCRIPTION_CREATED',
        entityType: 'prescriptions',
        entityId: data.id,
        details: { patient_id: variables.patientId, item_count: variables.items.length },
        severity: 'info',
      });
      void triggerWorkflow({
        type: WORKFLOW_EVENT_TYPES.PRESCRIPTION_CREATED,
        sourceRole: 'doctor',
        patientId: variables.patientId,
        data: { prescriptionId: data.id, consultationId: variables.consultationId ?? null },
        priority: 'normal',
      });
    },
    onError: (error: Error) => {
      toast.error(`Failed to create prescription: ${error.message}`);
    },
  });
}

export function usePrescriptionsRealtime() {
  const queryClient = useQueryClient();
  const { hospital } = useAuth();

  useEffect(() => {
    if (!hospital?.id) return;

    const channel = supabase
      .channel('prescriptions-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'prescriptions',
          filter: `hospital_id=eq.${hospital.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
          queryClient.invalidateQueries({ queryKey: ['prescription-stats'] });
        }
      )
      .subscribe();

    return () => {
      channel.unsubscribe();
    };
  }, [hospital?.id, queryClient]);
}

/** Who is acting, or an error that the screen can show. */
function usePharmacist() {
  const { profile, hospital, user, primaryRole } = useAuth();
  return () => {
    // ADR-0004: a doctor may write prescriptions, but not check or dispense them.
    if (!hasPermission(primaryRole, 'prescriptions:dispense'))
      throw new Error('Only a pharmacist can do this. Nothing was changed.');
    if (!profile?.id || !hospital?.id || !user?.id)
      throw new Error('You are signed out. Nothing was changed.');
    return { profileId: profile.id, userId: user.id, hospitalId: hospital.id };
  };
}

/** The row as it is now. The list may be a minute old, and notes are only ever added to. */
async function readNow(prescriptionId: string, allowed: readonly string[]) {
  const { data, error } = await supabase
    .from('prescriptions')
    .select('status, version, notes, allergy_alerts, drug_interactions, prescribed_by')
    .eq('id', prescriptionId)
    .maybeSingle();
  if (error || !data)
    throw new Error('The prescription could not be read. Nothing was changed. Try again.');
  if (!allowed.includes(data.status))
    throw new Error(
      `This prescription is ${statusInWords(data.status)} now. Nothing was changed.`
    );
  return data;
}

const CHANGED_MEANWHILE =
  'Someone else changed this prescription in the meantime. Nothing was changed. Open it again.';

export interface ApproveInput {
  prescriptionId: string;
  /** The version that the pharmacist read and checked. */
  seenVersion: number;
  notes?: string;
  /** What the pharmacist's safety check found. Added to the prescriber's record. */
  safety?: { allergy_alerts: unknown[]; drug_interactions: unknown[] };
}

export function useApprovePrescription() {
  const queryClient = useQueryClient();
  const pharmacist = usePharmacist();
  const { logActivity } = useAudit();

  return useMutation({
    mutationFn: async ({ prescriptionId, seenVersion, notes, safety }: ApproveInput) => {
      const { profileId } = pharmacist();
      const now = await readNow(prescriptionId, ['pending']);
      if (now.version !== seenVersion) throw new Error(CHANGED_MEANWHILE);
      const asArray = (value: Json | null) => (Array.isArray(value) ? value : []);
      const time = new Date().toISOString();
      const { data, error } = await supabase
        .from('prescriptions')
        .update({
          status: 'verified',
          verified_by: profileId,
          verified_at: time,
          updated_at: time,
          version: now.version + 1,
          ...(notes && { notes: appendToThread(now.notes, 'pharmacist', asFreeText(notes)) }),
          ...(safety && {
            allergy_alerts: [...asArray(now.allergy_alerts), ...(safety.allergy_alerts as Json[])],
            drug_interactions: [
              ...asArray(now.drug_interactions),
              ...(safety.drug_interactions as Json[]),
            ],
          }),
        })
        .eq('id', prescriptionId)
        .eq('version', now.version)
        .eq('status', 'pending')
        .select('id, status, notes, version, verified_at, allergy_alerts, drug_interactions');
      if (error) throw new Error('The approval was not saved. Try again.');
      if (!data?.length) throw new Error(CHANGED_MEANWHILE);
      return data[0] as unknown as Partial<Prescription> & { id: string };
    },
    onSuccess: ({ id }) => {
      void logActivity({
        actionType: 'PRESCRIPTION_APPROVED',
        entityType: 'prescriptions',
        entityId: id,
        severity: 'info',
      });
    },
    onSettled: () => refreshPharmacy(queryClient),
  });
}

/**
 * Gives the medicines out. Rejects when nothing was changed. When a part did not happen it
 * resolves with `isComplete: false`, and the caller shows what was done and what was not.
 */
export function useDispensePrescription() {
  const queryClient = useQueryClient();
  const pharmacist = usePharmacist();

  return useMutation({
    mutationFn: async (request: DispenseRequest) => {
      const actor = pharmacist();
      if (!navigator.onLine)
        throw new DispenseRefused('You are offline. Nothing was given or changed.');
      return dispensePrescription(request, actor);
    },
    onSettled: () => refreshPharmacy(queryClient),
  });
}

/** Holds the prescription and asks the doctor who wrote it. The question goes into the thread. */
export function useAskPrescriber() {
  const queryClient = useQueryClient();
  const pharmacist = usePharmacist();
  const { logActivity } = useAudit();
  const { triggerWorkflow } = useWorkflowOrchestrator();

  return useMutation({
    mutationFn: async ({
      prescription,
      question,
    }: {
      prescription: Pick<Prescription, 'id' | 'patient_id' | 'patient'>;
      question: string;
    }) => {
      pharmacist();
      const text = asFreeText(question);
      if (!text) throw new Error('Write the question first.');
      const now = await readNow(prescription.id, ASKABLE_STATUSES);
      const { data, error } = await supabase
        .from('prescriptions')
        .update({
          status: 'pending_clarification',
          notes: appendToThread(now.notes, 'pharmacist', text),
          version: now.version + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', prescription.id)
        .eq('version', now.version)
        .in('status', [...ASKABLE_STATUSES])
        .select('id');
      if (error) throw new Error('The question was not saved. Try again.');
      if (!data?.length) throw new Error(CHANGED_MEANWHILE);

      const { told } = await triggerWorkflow({
        type: WORKFLOW_EVENT_TYPES.PRESCRIPTION_CLARIFICATION_REQUESTED,
        sourceRole: 'pharmacist',
        patientId: prescription.patient_id,
        data: {
          prescriptionId: prescription.id,
          prescriberId: now.prescribed_by,
          reason: text,
          ...(prescription.patient && {
            patientName: `${prescription.patient.first_name} ${prescription.patient.last_name}`,
          }),
        },
        priority: 'high',
      });
      return { id: prescription.id, told };
    },
    onSuccess: ({ id }) => {
      void logActivity({
        actionType: 'PRESCRIPTION_CLARIFICATION_REQUESTED',
        entityType: 'prescriptions',
        entityId: id,
        severity: 'info',
      });
    },
    onSettled: () => refreshPharmacy(queryClient),
  });
}

/** Clears headers that were saved without medicines. One that got its medicines stays. */
export function useCancelEmptyPrescriptions() {
  const queryClient = useQueryClient();
  const pharmacist = usePharmacist();

  return useMutation({
    mutationFn: async (ids: string[]) => {
      pharmacist();
      const { data: items, error: itemsError } = await supabase
        .from('prescription_items')
        .select('prescription_id')
        .in('prescription_id', ids);
      if (itemsError) throw itemsError;
      const filled = new Set(items.map(({ prescription_id }) => prescription_id));
      const { data, error } = await supabase
        .from('prescriptions')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .in(
          'id',
          ids.filter((id) => !filled.has(id))
        )
        .in('status', [...OPEN_STATUSES])
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Nothing was cancelled');
      return data.length;
    },
    onSuccess: (count) =>
      toast.success(
        count === 1 ? 'Empty prescription cancelled' : `${count} empty prescriptions cancelled`
      ),
    onError: () => toast.error('Not cancelled. Try again.'),
    onSettled: () => refreshPharmacy(queryClient),
  });
}
