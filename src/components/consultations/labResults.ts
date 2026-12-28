import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { subDays } from 'date-fns';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { CRITICAL_RECEIPT_ACTION } from '@/hooks/useCriticalResultSafeguard';
import { WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';

export interface LabResult {
  id: string;
  patient_id: string;
  test_name: string;
  is_critical: boolean | null;
  completed_at: string | null;
  result_notes: string | null;
  results: Json | null;
  normal_range: string | null;
  patient?: { first_name: string; last_name: string; mrn: string } | null;
}

const RESULT_COLUMNS =
  'id, patient_id, test_name, is_critical, completed_at, result_notes, results, normal_range';

export const REVIEW_DAYS = 30;
/** Rows read in full at once. The count next to them is always the whole number. */
const SHOWN_AT_MOST = 50;
const REVIEWED_ACTION = 'lab_result_reviewed';
/** Reminders that arrive with a result. Marking the result closes them. */
export const RESULT_TASK_TYPES: string[] = [
  WORKFLOW_EVENT_TYPES.LAB_RESULTS_READY,
  WORKFLOW_EVENT_TYPES.LAB_CRITICAL_ALERT,
];

interface Mark {
  entity_id: string | null;
  created_at: string;
}

/** Results nobody has marked since they came in. A result that was corrected later counts again. */
export function notReviewed<T extends Pick<LabResult, 'id' | 'completed_at' | 'is_critical'>>(
  results: readonly T[],
  marks: readonly Mark[]
): T[] {
  const markedAt = new Map<string, number>();
  for (const { entity_id, created_at } of marks) {
    if (!entity_id) continue;
    markedAt.set(entity_id, Math.max(markedAt.get(entity_id) ?? 0, Date.parse(created_at)));
  }
  const arrived = (result: T) => Date.parse(result.completed_at ?? '') || 0;
  return results
    .filter((result) => (markedAt.get(result.id) ?? -1) < arrived(result))
    .sort(
      (a, b) =>
        Number(b.is_critical ?? false) - Number(a.is_critical ?? false) || arrived(a) - arrived(b)
    );
}

/**
 * Finished tests this doctor ordered and has not reviewed yet: critical first, then the oldest.
 *
 * The mark is a row in `activity_logs`. A doctor can read their own rows there, the row cannot be
 * changed afterwards, and the laboratory's values in `lab_orders.results` stay untouched.
 */
export function useMyResults() {
  const { user, profile, hospital } = useAuth();
  return useQuery({
    // Shares the prefix that the laboratory's own changes refresh.
    queryKey: ['lab-orders', 'my-results', profile?.id],
    enabled: !!user?.id && !!profile?.id && !!hospital?.id,
    refetchInterval: 60_000,
    queryFn: async (): Promise<{ total: number; results: LabResult[] }> => {
      const since = subDays(new Date(), REVIEW_DAYS).toISOString();
      const [finished, marks] = await Promise.all([
        supabase
          .from('lab_orders')
          .select('id, completed_at, is_critical')
          .eq('hospital_id', hospital!.id)
          .eq('ordered_by', profile!.id)
          .eq('status', 'completed')
          .gte('completed_at', since)
          .order('completed_at', { ascending: false }),
        supabase
          .from('activity_logs')
          .select('entity_id, created_at')
          .eq('user_id', user!.id)
          .in('action_type', [REVIEWED_ACTION, CRITICAL_RECEIPT_ACTION])
          .gte('created_at', since)
          .order('created_at', { ascending: false }),
      ]);
      if (finished.error) throw finished.error;
      if (marks.error) throw marks.error;

      const open = notReviewed(finished.data, marks.data);
      if (open.length === 0) return { total: 0, results: [] };
      const ids = open.slice(0, SHOWN_AT_MOST).map(({ id }) => id);
      const { data, error } = await supabase
        .from('lab_orders')
        .select(`${RESULT_COLUMNS}, patient:patients(first_name, last_name, mrn)`)
        .in('id', ids);
      if (error) throw error;
      const rows = new Map((data as unknown as LabResult[]).map((row) => [row.id, row]));
      return {
        total: open.length,
        results: ids.map((id) => rows.get(id)).filter((row): row is LabResult => !!row),
      };
    },
  });
}

/** The newest finished tests of one patient, whoever ordered them. */
export function useLatestResults(patientId: string | undefined, limit = 5) {
  const { hospital } = useAuth();
  return useQuery({
    queryKey: ['lab-orders', 'latest-results', patientId, limit],
    enabled: !!patientId && !!hospital?.id,
    queryFn: async (): Promise<LabResult[]> => {
      const { data, error } = await supabase
        .from('lab_orders')
        .select(RESULT_COLUMNS)
        .eq('hospital_id', hospital!.id)
        .eq('patient_id', patientId!)
        .eq('status', 'completed')
        .order('completed_at', { ascending: false, nullsFirst: false })
        .limit(limit);
      if (error) throw error;
      return data as LabResult[];
    },
  });
}

export function useMarkReviewed() {
  const { user, profile, hospital } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (result: LabResult) => {
      if (!user?.id || !hospital?.id) throw new Error('signed out');
      const { error } = await supabase.from('activity_logs').insert({
        user_id: user.id,
        hospital_id: hospital.id,
        action_type: REVIEWED_ACTION,
        entity_type: 'lab_order',
        entity_id: result.id,
        severity: 'info',
        details: { patient_id: result.patient_id, test_name: result.test_name },
      });
      if (error) throw error;
      if (!profile?.id) return;
      await supabase
        .from('task_assignments')
        .update({ status: 'completed', completed_at: new Date().toISOString() })
        .eq('assigned_to', profile.id)
        .eq('patient_id', result.patient_id)
        .in('task_type', RESULT_TASK_TYPES)
        .like('title', `Review ${result.test_name}%`)
        .neq('status', 'completed');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lab-orders', 'my-results'] }),
    onError: (_error, result) =>
      toast.error(`${result.test_name} was not marked as reviewed. Try again.`),
  });
}

/** What the laboratory wrote, else the values it entered. */
export function resultText({ result_notes, results }: LabResult): string {
  if (result_notes?.trim()) return result_notes.trim();
  const values =
    results && typeof results === 'object' && !Array.isArray(results) ? results.rawValues : null;
  if (!values || typeof values !== 'object' || Array.isArray(values)) return '';
  return Object.entries(values)
    .filter(([, value]) => value !== null && String(value).trim())
    .map(([name, value]) => (name === 'value' ? String(value) : `${name}: ${String(value)}`))
    .join(', ');
}
