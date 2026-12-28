import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import { useAuth } from '@/contexts/AuthContext';

export interface NewTask {
  /** Made when the form opens, so that trying again cannot add the task twice. */
  id: string;
  title: string;
  priority: 'normal' | 'high' | 'urgent';
  /** From a `datetime-local` field: local time without a zone. Empty when there is none. */
  due: string;
}

/** Adds a task to the nurse's own list. `useMyTasks` reads the list and completes tasks. */
export function useAddMyTask() {
  const { hospital, profile } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, title, priority, due }: NewTask) => {
      if (!hospital?.id || !profile?.id) throw new Error('The profile has not loaded.');
      const row: TablesInsert<'task_assignments'> = {
        id,
        hospital_id: hospital.id,
        title: title.trim(),
        priority,
        status: 'pending',
        due_date: due ? new Date(due).toISOString() : null,
        assigned_to: profile.id,
        assigned_by: profile.id,
      };
      const { error } = await supabase.from('task_assignments').insert(row);
      if (error && error.code !== '23505') throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['my-tasks'] }),
  });
}
