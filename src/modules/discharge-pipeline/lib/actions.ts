import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { assertOnlineForCriticalAction } from '@/modules/offline-store';
import { DischargeError, type DischargePart, type Told } from '../types';
import { myPart } from './state';

interface Request {
  action: 'initiate' | 'approve' | 'reject' | 'cancel' | 'discharge_ama';
  workflowId?: string;
  patientId?: string;
  consultationId?: string;
  clearance?: DischargePart;
  returnTo?: 'doctor' | 'pharmacist' | 'billing';
  reason?: string;
  metadata?: object;
}

async function ask(request: Request): Promise<Told> {
  const { data, error } = await supabase.functions.invoke('discharge-workflow', { body: request });
  if (!error) return ((data as { told?: Told } | null)?.told ?? {}) as Told;

  // supabase-js puts the server's answer on `context` and says only "non-2xx" itself.
  const answer = (await (error as { context?: Response }).context?.json?.().catch(() => null)) as
    { error?: string; code?: string; due?: number } | null | undefined;
  throw new DischargeError(
    answer?.error ?? 'The discharge service did not answer. Check the connection and try again.',
    answer?.code,
    answer?.due
  );
}

/**
 * The steps of a discharge. Each one resolves with who was told, or rejects with a `DischargeError`
 * whose message can be shown as it is. Nothing is shown here: the dialog keeps what was typed and
 * shows the message next to it.
 */
export function useDischargeActions() {
  const { primaryRole } = useAuth();
  const queryClient = useQueryClient();
  const part = myPart(primaryRole);

  const { mutateAsync, isPending } = useMutation({
    mutationFn: (request: Request) => {
      // ADR-0013: a release is checked against the server at that moment, never queued.
      if (request.clearance === 'nurse') assertOnlineForCriticalAction('discharge:complete');
      return ask(request);
    },
    // Also after a refusal: it usually means that someone else has moved the discharge on.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['discharges'] }),
  });

  return {
    isPending,
    start: (request: { patientId: string; consultationId?: string; metadata: object }) =>
      mutateAsync({ action: 'initiate', ...request }),
    /** Gives the clearance of the role the person works in now. */
    clear: (workflowId: string, metadata: object, reason?: string) =>
      mutateAsync({
        action: 'approve',
        workflowId,
        clearance: part ?? undefined,
        metadata,
        reason,
      }),
    sendBack: (workflowId: string, returnTo: Request['returnTo'], reason: string) =>
      mutateAsync({ action: 'reject', workflowId, returnTo, reason }),
    cancel: (workflowId: string, reason: string) =>
      mutateAsync({ action: 'cancel', workflowId, reason }),
    leaveAgainstAdvice: (request: {
      patientId: string;
      consultationId?: string;
      reason: string;
      metadata: object;
    }) => mutateAsync({ action: 'discharge_ama', ...request }),
  };
}
