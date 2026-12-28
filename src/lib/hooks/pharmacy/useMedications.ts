import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useEffect } from 'react';
import { MEDICATION_COLUMNS } from '@/lib/queryColumns';

export interface Medication {
  id: string;
  hospital_id: string;
  name: string;
  generic_name: string | null;
  category: string | null;
  form: string | null;
  strength: string | null;
  unit: string | null;
  manufacturer: string | null;
  current_stock: number;
  minimum_stock: number;
  unit_price: number | null;
  expiry_date: string | null;
  batch_number: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

const PAGE_SIZE = 1000;

/** Every stock item that is in use, one row for each batch. */
export function useMedications() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['medications', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return [];

      // The database returns at most 1000 rows. A medicine that is cut off would look "not found".
      const all: Medication[] = [];
      for (;;) {
        const { data, error } = await supabase
          .from('medications')
          .select(MEDICATION_COLUMNS.list)
          .eq('hospital_id', hospital.id)
          .eq('is_active', true)
          .order('name')
          .order('id')
          .range(all.length, all.length + PAGE_SIZE - 1);
        if (error) throw error;
        all.push(...(data as unknown as Medication[]));
        if (data.length < PAGE_SIZE) return all;
      }
    },
    enabled: !!hospital?.id,
    // Colleagues give out the same stock: show what is cached and read it again at once.
    staleTime: 0,
  });
}

export function useMedicationsRealtime() {
  const queryClient = useQueryClient();
  const { hospital } = useAuth();

  useEffect(() => {
    if (!hospital?.id) return;

    const channel = supabase
      .channel('medications-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'medications',
          filter: `hospital_id=eq.${hospital.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['medications'] });
        }
      )
      .subscribe();

    return () => {
      channel.unsubscribe();
    };
  }, [hospital?.id, queryClient]);
}
