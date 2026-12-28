import { useMutation, useQuery } from '@tanstack/react-query';

import type { ClinicalDocument } from '@/components/documents/documentTypes';
import {
  byWhatToDoFirst,
  COLLECTED_STATUSES,
  IMAGING_CATEGORY,
  OPEN_STATUSES,
  type LabOrder,
} from '@/components/lab/labOrder';
import {
  finalReportUpdate,
  imagingOrderInsert,
  preliminaryUpdate,
  safetyUpdate,
  type ClearedAnswers,
  type FinalReport,
  type ImagingOrderDraft,
  type Reading,
} from '@/components/radiology/imaging';
import { useAuth } from '@/contexts/AuthContext';
import { changeLabOrder, useRefreshOrders, type OrderPatient } from '@/hooks/useLabOrders';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { supabase } from '@/integrations/supabase/client';
import { CRITICAL_RADIOLOGY_FINDINGS } from '@/lib/clinical/radiologyWorkflowRules';

export type RadiologyOrder = LabOrder & {
  patient: (OrderPatient & { allergies: string[] | null }) | null;
};

const COLUMNS =
  '*, patient:patients(id, first_name, last_name, mrn, date_of_birth, gender, allergies)';
export const FINISHED_STUDIES_LIMIT = 200;

/** Every open imaging order and the newest finished ones: what to do first is at the top. */
export function useRadiologyOrders() {
  const { hospital } = useAuth();
  return useQuery({
    queryKey: ['lab-orders', 'radiology', hospital?.id],
    enabled: !!hospital?.id,
    refetchInterval: 30_000,
    queryFn: async (): Promise<RadiologyOrder[]> => {
      const studies = () =>
        supabase
          .from('lab_orders')
          .select(COLUMNS)
          .eq('hospital_id', hospital!.id)
          .eq('test_category', IMAGING_CATEGORY);
      const [open, finished] = await Promise.all([
        studies().in('status', OPEN_STATUSES).order('created_at', { ascending: true }),
        studies()
          .in('status', ['completed', 'cancelled'])
          .order('updated_at', { ascending: false })
          .limit(FINISHED_STUDIES_LIMIT),
      ]);
      const failed = open.error ?? finished.error;
      if (failed) throw failed;
      const rows = [...(open.data ?? []), ...(finished.data ?? [])] as RadiologyOrder[];
      return [...new Map(rows.map((order) => [order.id, order])).values()].sort(byWhatToDoFirst);
    },
  });
}

export type ImagingDocument = ClinicalDocument & { patient_id: string };

/** Scans and reports that were uploaded as documents, by patient. */
export function useImagingDocuments(patientIds: readonly string[]) {
  const { hospital } = useAuth();
  const ids = [...new Set(patientIds)].sort();
  return useQuery({
    queryKey: ['documents', hospital?.id, 'imaging', ids],
    enabled: !!hospital?.id && ids.length > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<ImagingDocument[]> => {
      const { data, error } = await supabase
        .from('documents')
        .select('*, patient:patients(first_name, last_name, mrn)')
        .eq('hospital_id', hospital!.id)
        .eq('document_type', 'imaging')
        .in('patient_id', ids)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as ImagingDocument[];
    },
  });
}

export function useCreateImagingOrder() {
  const { hospital, profile } = useAuth();
  const refresh = useRefreshOrders();
  return useMutation({
    mutationFn: async (draft: ImagingOrderDraft): Promise<LabOrder> => {
      if (!hospital?.id || !profile?.id) throw new Error('signed out');
      const { data, error } = await supabase
        .from('lab_orders')
        .insert(imagingOrderInsert(draft, { hospitalId: hospital.id, orderedBy: profile.id }))
        .select('*')
        .single();
      if (error) throw error;
      return data;
    },
    onSettled: refresh,
  });
}

export function useClearForScan() {
  const { profile } = useAuth();
  const refresh = useRefreshOrders();
  return useMutation({
    mutationFn: ({ order, answers }: { order: LabOrder; answers: ClearedAnswers }) =>
      changeLabOrder(order.id, ['pending'], (current) =>
        safetyUpdate(current, answers, { by: profile?.id ?? null })
      ),
    onSettled: refresh,
  });
}

/**
 * A first impression or the signed report, after the safety check only. A critical finding also goes to the
 * ordering doctor.
 */
export function useSaveReading() {
  const { profile } = useAuth();
  const refresh = useRefreshOrders();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  return useMutation({
    mutationFn: async ({
      order,
      reading,
    }: {
      order: RadiologyOrder;
      reading: ({ final: true } & FinalReport) | ({ final: false } & Reading);
    }): Promise<{ order: RadiologyOrder; doctorTold: boolean }> => {
      const saved = await changeLabOrder(order.id, COLLECTED_STATUSES, (current) => {
        if (!reading.final) return preliminaryUpdate(current, reading);
        const { final: _final, ...report } = reading;
        return finalReportUpdate(current, report, { by: profile?.id ?? null });
      });
      const result = { order: { ...order, ...saved }, doctorTold: false };
      if (!reading.isCritical && !reading.final) return result;

      const notice = triggerWorkflow({
        type: reading.isCritical
          ? WORKFLOW_EVENT_TYPES.LAB_CRITICAL_ALERT
          : WORKFLOW_EVENT_TYPES.LAB_RESULTS_READY,
        patientId: order.patient_id,
        data: {
          labOrderId: order.id,
          testName: order.test_name,
          criticalSummary: CRITICAL_RADIOLOGY_FINDINGS.find(
            ({ code }) => code === reading.criticalFindingCode
          )?.name,
        },
        priority: reading.isCritical ? 'urgent' : 'normal',
      });
      if (!reading.isCritical) return result;
      const { told, onlyAdmins } = await notice;
      return { ...result, doctorTold: told > 0 && !onlyAdmins };
    },
    onSettled: refresh,
  });
}
