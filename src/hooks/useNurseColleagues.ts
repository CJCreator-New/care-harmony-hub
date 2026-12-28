import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export interface Colleague {
  /** `profiles.id` */
  id: string;
  name: string;
}

/** The other active nurses of this hospital: to hand over to, or to witness a high-alert dose. */
export function useNurseColleagues() {
  const { hospital, profile } = useAuth();
  return useQuery({
    queryKey: ['nurse-colleagues', hospital?.id, profile?.id],
    enabled: !!hospital?.id && !!profile?.id,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Colleague[]> => {
      const { data: roles, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id')
        .eq('hospital_id', hospital!.id)
        .eq('role', 'nurse');
      if (rolesError) throw rolesError;
      const userIds = (roles ?? []).map((role) => role.user_id);
      if (userIds.length === 0) return [];
      const { data, error } = await supabase
        .from('profiles')
        .select('id, first_name, last_name')
        .eq('hospital_id', hospital!.id)
        .eq('is_active', true)
        .in('user_id', userIds)
        .order('first_name');
      if (error) throw error;
      return (data ?? [])
        .filter((nurse) => nurse.id !== profile!.id)
        .map((nurse) => ({ id: nurse.id, name: `${nurse.first_name} ${nurse.last_name}`.trim() }));
    },
  });
}
