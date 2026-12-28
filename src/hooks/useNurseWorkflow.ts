import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { queueDayStart } from '@/hooks/useQueue';

/**
 * Today's preparation checklists. New code uses `isReadyForDoctor(entry)` on the entries of
 * `useActiveQueue`, which carry their own checklist.
 */
export function usePatientChecklists() {
  const { hospital } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['patient-prep-checklists', hospital?.id],
    enabled: !!hospital?.id,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data: rows, error: readError } = await supabase
        .from('patient_prep_checklists')
        .select('*')
        .eq('hospital_id', hospital!.id)
        .gte('created_at', queueDayStart())
        .order('created_at', { ascending: false })
        .limit(500);
      if (readError) throw readError;
      return rows ?? [];
    },
  });
  return { checklists: data ?? [], loading: isLoading, error: error?.message ?? null, refetch };
}
