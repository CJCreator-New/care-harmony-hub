import { useQuery } from '@tanstack/react-query';
import { startOfDay } from 'date-fns';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { localDay } from '@/lib/hooks/appointments';

export interface DoctorStats {
  /** Appointments with this doctor today that were not cancelled or missed. */
  appointmentsToday: number;
  /** Visits this doctor completed today. */
  completedToday: number;
  /** Tests this doctor ordered that the laboratory has not finished. */
  testsAtLab: number;
}

type Counted = { count: number | null; error: unknown };
const counted = ({ count, error }: Counted): number => {
  if (error) throw error;
  if (count === null) throw new Error('The database returned no count');
  return count;
};

/** Counted from the tables themselves, for the hospital's own day. */
export function useDoctorStats() {
  const { profile, hospital } = useAuth();
  const today = localDay();

  return useQuery({
    queryKey: ['doctor-stats', profile?.id, today],
    enabled: !!profile?.id && !!hospital?.id,
    refetchInterval: 60_000,
    queryFn: async (): Promise<DoctorStats> => {
      const only = { count: 'exact', head: true } as const;
      const [appointments, visits, tests] = await Promise.all([
        supabase
          .from('appointments')
          .select('id', only)
          .eq('hospital_id', hospital!.id)
          .eq('doctor_id', profile!.id)
          .eq('scheduled_date', today)
          .not('status', 'in', '(cancelled,no_show)'),
        supabase
          .from('consultations')
          .select('id', only)
          .eq('hospital_id', hospital!.id)
          .eq('doctor_id', profile!.id)
          .eq('status', 'completed')
          .gte('completed_at', startOfDay(new Date()).toISOString()),
        supabase
          .from('lab_orders')
          .select('id', only)
          .eq('hospital_id', hospital!.id)
          .eq('ordered_by', profile!.id)
          .in('status', ['pending', 'sample_collected', 'in_progress']),
      ]);
      return {
        appointmentsToday: counted(appointments),
        completedToday: counted(visits),
        testsAtLab: counted(tests),
      };
    },
  });
}
