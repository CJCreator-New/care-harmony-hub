import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { TablesUpdate } from '@/integrations/supabase/types';

export interface MyTask {
  id: string;
  title: string;
  description: string | null;
  priority: string;
  due_date: string | null;
  created_at: string;
  patient: { id: string; first_name: string; last_name: string; mrn: string } | null;
  assigned_by_profile: { first_name: string; last_name: string } | null;
}

const PRIORITY_ORDER = ['urgent', 'high', 'normal', 'medium', 'low'];
const rank = (task: MyTask) => {
  const index = PRIORITY_ORDER.indexOf(task.priority);
  return index === -1 ? 0 : index; // an unknown word goes on top: it could be urgent
};

/** The open tasks of the person who is signed in, most urgent first, then the oldest. */
export function useMyTasks() {
  const { hospital, profile } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['my-tasks', profile?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('task_assignments')
        .select(
          'id, title, description, priority, due_date, created_at, ' +
            'patient:patients(id, first_name, last_name, mrn), ' +
            'assigned_by_profile:profiles!task_assignments_assigned_by_fkey(first_name, last_name)'
        )
        .eq('hospital_id', hospital!.id)
        // Tasks name people by profile id, not by sign-in id.
        .eq('assigned_to', profile!.id)
        .in('status', ['pending', 'in_progress'])
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data as unknown as MyTask[]).sort((a, b) => rank(a) - rank(b));
    },
    enabled: !!hospital?.id && !!profile?.id,
    refetchInterval: 60_000,
  });

  const { mutateAsync: setDone } = useMutation({
    mutationFn: async ({ id, done }: { id: string; done: boolean }) => {
      const change: TablesUpdate<'task_assignments'> = done
        ? { status: 'completed', completed_at: new Date().toISOString() }
        : { status: 'pending', completed_at: null };
      const { data, error } = await supabase
        .from('task_assignments')
        .update(change)
        .eq('id', id)
        .select('id');
      if (error) throw error;
      // Row level security hides a refused update: it changes no row and reports no error.
      if (!data?.length) throw new Error('The task was not changed.');
    },
    onSuccess: () => {
      // The doctor's dashboard keeps its own list of the same rows.
      void queryClient.invalidateQueries({ queryKey: ['task-assignments'] });
      return queryClient.invalidateQueries({ queryKey: ['my-tasks'] });
    },
  });

  return { ...query, setDone };
}
