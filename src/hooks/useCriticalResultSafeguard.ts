import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { IMAGING_CATEGORY } from '@/components/lab/labOrder';
import {
  NO_READ_BACK,
  selectSafeguardAlerts,
  type CriticalLabOrderLike,
  type SafeguardAlert,
  type SafeguardRole,
} from '@/lib/clinical/criticalResultSafeguard';

/** Roles that see critical results in the dock. A person with two roles acts as the first of them. */
const ROLES: Record<string, SafeguardRole> = {
  lab_technician: 'lab_technician',
  admin: 'admin',
  doctor: 'doctor',
  nurse: 'nurse',
};
/** The most open results that are read at once. The newest come first, and the bar says so if there are more. */
const OPEN_LIMIT = 200;
const POLL_MS = 30_000;
export const CRITICAL_RECEIPT_ACTION = 'critical_result_receipt';

export interface SafeguardOrder extends CriticalLabOrderLike {
  readonly test_name: string;
  readonly test_category?: string | null;
  readonly patient_id: string;
  readonly result_notes?: string | null;
  readonly patient?: {
    first_name?: string | null;
    last_name?: string | null;
    mrn?: string | null;
  } | null;
}

export const isImaging = (order: SafeguardOrder) => order.test_category === IMAGING_CATEGORY;

/**
 * Critical results without a recorded read-back that this person must see. Polling (not realtime)
 * is deliberate: it keeps working if realtime is unavailable. A load failure is reported, so the
 * dock can say that critical results are missing.
 */
export function useCriticalResultSafeguard() {
  const { user, profile, roles } = useAuth();
  const queryClient = useQueryClient();
  const hospitalId = profile?.hospital_id ?? null;
  const roleList = useMemo(() => (roles ?? []).map(String), [roles]);
  const heldRole = Object.keys(ROLES).find((role) => roleList.includes(role));
  const role = heldRole ? ROLES[heldRole] : null;
  const enabled = !!user && !!hospitalId && !!role;

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, [enabled]);

  const ordersQuery = useQuery({
    queryKey: ['critical-result-safeguard', hospitalId],
    enabled,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    // No limit of age: only a read-back ends it.
    queryFn: async (): Promise<SafeguardOrder[]> => {
      const { data, error } = await supabase
        .from('lab_orders')
        .select(
          'id, test_name, test_category, patient_id, status, is_critical, ordered_by, completed_at, critical_notified_at, updated_at, result_notes, results, patient:patients(first_name, last_name, mrn)'
        )
        .eq('hospital_id', hospitalId!)
        .eq('is_critical', true)
        .or('status.is.null,status.neq.cancelled')
        .or(NO_READ_BACK)
        .order('updated_at', { ascending: false })
        .limit(OPEN_LIMIT);
      if (error) throw error;
      return (data ?? []) as unknown as SafeguardOrder[];
    },
  });

  const receiptsQuery = useQuery({
    queryKey: ['critical-result-safeguard', 'receipts', user?.id],
    enabled,
    refetchInterval: POLL_MS,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from('activity_logs')
        .select('entity_id')
        .eq('user_id', user!.id)
        .eq('action_type', CRITICAL_RECEIPT_ACTION)
        .order('created_at', { ascending: false })
        .limit(1000);
      // Receipts only hide alerts; if they cannot be read, show everything.
      if (error) return [];
      return (data ?? []).flatMap(({ entity_id }) => entity_id ?? []);
    },
  });

  const receipts = useMemo(() => new Set(receiptsQuery.data ?? []), [receiptsQuery.data]);

  const alerts: SafeguardAlert<SafeguardOrder>[] = useMemo(
    () =>
      enabled
        ? selectSafeguardAlerts(
            ordersQuery.data ?? [],
            { profileId: profile?.id, roles: roleList },
            now,
            receipts
          )
        : [],
    [enabled, ordersQuery.data, profile?.id, roleList, now, receipts]
  );

  const receiptMutation = useMutation({
    mutationFn: async (alert: SafeguardAlert<SafeguardOrder>) => {
      const { error } = await supabase.from('activity_logs').insert({
        user_id: user!.id,
        hospital_id: hospitalId,
        action_type: CRITICAL_RECEIPT_ACTION,
        entity_type: 'lab_order',
        entity_id: alert.order.id,
        severity: 'warning',
        details: {
          patient_id: alert.order.patient_id,
          test_name: alert.order.test_name,
          stage: alert.stage,
          minutes_open: alert.minutesOpen,
          ordering_clinician: alert.isOrderingClinician,
          source: 'interim-safeguard-s0-08',
        },
      });
      if (error) throw error;
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ['critical-result-safeguard', 'receipts', user?.id],
      }),
  });

  return {
    enabled,
    alerts,
    role,
    /** More results are open than were read. */
    hasMore: ordersQuery.data?.length === OPEN_LIMIT,
    isDown: ordersQuery.isError,
    recordReceipt: receiptMutation.mutateAsync,
    /** The order whose receipt is on its way. */
    recordingId: receiptMutation.isPending ? receiptMutation.variables.order.id : null,
  };
}
