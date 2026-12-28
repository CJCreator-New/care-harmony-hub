import { supabase } from '@/integrations/supabase/client';

export async function resolveAuthUserIdByProfileId(profileId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('user_id')
    .eq('id', profileId)
    .maybeSingle();

  if (error) throw error;
  return data?.user_id ?? null;
}
