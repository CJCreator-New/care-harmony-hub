import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import {
  useWorkflowOrchestrator,
  WORKFLOW_EVENT_TYPES,
  type HandoffOutcome,
} from '@/hooks/useWorkflowOrchestrator';

export type VitalsOutcome =
  /** The server has them. */
  | 'saved'
  /** On this device, and sent when the connection returns. */
  | 'kept';

const isPatientId = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

type SaveError = { code?: string; message?: string };

/** No answer from the server, as opposed to a refusal by it. */
const isNoConnection = (error: SaveError) =>
  !error.code && /failed to fetch|network|load failed|timed? ?out/i.test(error.message ?? '');

/**
 * Saves one set of vitals, or keeps it on the device when there is no connection (ADR-0013).
 * The row carries its own id, so a second try cannot save the same reading twice.
 * Throws when it was neither saved nor kept.
 */
export function useSaveVitals() {
  const { isOnline, queueAction } = useOfflineSync();
  const queryClient = useQueryClient();

  return useCallback(
    async (row: TablesInsert<'vital_signs'>, patientName: string): Promise<VitalsOutcome> => {
      const keep = (): VitalsOutcome => {
        const kept = queueAction(
          'create',
          'vital_signs',
          { ...row, client_recorded_at: new Date().toISOString() },
          patientName
        );
        if (!kept) throw new Error('This device could not keep the vitals.');
        return 'kept';
      };
      // Offline the nurse may have given an MRN. The queue finds the patient when it sends.
      if (!isOnline || !isPatientId(row.patient_id)) return keep();

      const { error } = await supabase.from('vital_signs').insert(row);
      if (error && error.code !== '23505') {
        if (isNoConnection(error)) return keep();
        throw error;
      }
      void queryClient.invalidateQueries({ queryKey: ['vital-signs'] });
      return 'saved';
    },
    [isOnline, queueAction, queryClient]
  );
}

export interface CriticalNotice {
  patientId: string;
  patientName: string;
  /** The `vital_signs` id: one notice for each reading. */
  vitalSignsId: string;
  reasons: string[];
  /** The doctor this patient waits for. Without one, every active doctor is told. */
  doctorId?: string | null;
}

/** Tells the doctor about critical vitals. `told` 0 or `onlyAdmins` means: no doctor has it, so call. */
export function useTellDoctorCritical() {
  const { isOnline } = useOfflineSync();
  const { triggerWorkflow } = useWorkflowOrchestrator();

  return useCallback(
    async ({
      patientId,
      patientName,
      vitalSignsId,
      reasons,
      doctorId,
    }: CriticalNotice): Promise<HandoffOutcome> => {
      if (!isOnline) return { told: 0 };
      return triggerWorkflow({
        type: WORKFLOW_EVENT_TYPES.VITALS_CRITICAL_ALERT,
        sourceRole: 'nurse',
        patientId,
        data: {
          patientName,
          vitalSignsId,
          summary: reasons.join(', '),
          ...(doctorId ? { doctorId } : {}),
        },
        priority: 'urgent',
      });
    },
    [isOnline, triggerWorkflow]
  );
}
