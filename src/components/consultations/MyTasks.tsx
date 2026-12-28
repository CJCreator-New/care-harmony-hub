import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, isPast } from 'date-fns';
import { ListChecks } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

import { DataError } from '@/components/common/DataStatus';
import { fullName } from '@/components/patients/patientFormat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { RESULT_TASK_TYPES } from './labResults';

type OpenTask = Pick<
  Tables<'task_assignments'>,
  'id' | 'title' | 'description' | 'due_date' | 'priority' | 'patient_id'
> & { patient: { first_name: string; last_name: string } | null };

const LISTED_ELSEWHERE = [
  WORKFLOW_EVENT_TYPES.PRESCRIPTION_CLARIFICATION_REQUESTED,
  ...RESULT_TASK_TYPES,
];

/** Open tasks for this person: follow-ups, referrals and hand-offs. One press finishes one. */
export function MyTasks() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: ['task-assignments', 'mine', profile?.id],
    enabled: !!profile?.id,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data: tasks, error } = await supabase
        .from('task_assignments')
        .select(
          'id, title, description, due_date, priority, patient_id, patient:patients(first_name, last_name)'
        )
        .eq('assigned_to', profile!.id)
        .in('status', ['pending', 'in_progress'])
        // Questions and results have their own lists on the page, which close these tasks.
        .not('task_type', 'in', `(${LISTED_ELSEWHERE.join(',')})`)
        .order('due_date', { ascending: true, nullsFirst: false })
        .limit(20);
      if (error) throw error;
      return tasks as unknown as OpenTask[];
    },
  });
  const finish = useMutation({
    mutationFn: async (id: string) => {
      const { data: done, error } = await supabase
        .from('task_assignments')
        .update({ status: 'completed', completed_at: new Date().toISOString() })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      // Row-level security refuses by changing nothing.
      if (!done.length) throw new Error('not permitted');
    },
    onSuccess: () => {
      // The Hand-offs page keeps its own list of the same rows.
      void queryClient.invalidateQueries({ queryKey: ['my-tasks'] });
      return queryClient.invalidateQueries({ queryKey: ['task-assignments'] });
    },
    onError: () => toast.error('The task is still open. It could not be saved as done.'),
  });

  return (
    <section aria-labelledby="my-tasks-heading" className="space-y-3">
      <h2 id="my-tasks-heading" className="text-base font-semibold">
        My tasks
      </h2>
      {isError ? (
        <DataError resource="your tasks" onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton role="status" aria-label="Loading your tasks" className="h-24 rounded-xl" />
      ) : data.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          size="sm"
          className="surface"
          title="No open tasks"
          description="Follow-ups and referrals from your visits appear here."
        />
      ) : (
        <ul aria-label="Open tasks" className="surface divide-y">
          {data.map((task) => (
            <li
              key={task.id}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3"
            >
              <div className="min-w-0 flex-1 basis-56 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {task.title}
                  {task.priority === 'urgent' && <Badge variant="urgent">Urgent</Badge>}
                </p>
                <p className="text-muted-foreground">
                  {task.patient && task.patient_id && (
                    <Link to={`/patients/${task.patient_id}`} className="hover:underline">
                      {fullName(task.patient)}
                    </Link>
                  )}
                  {task.due_date && (
                    <span className={isPast(new Date(task.due_date)) ? 'text-destructive' : ''}>
                      {`${task.patient ? ', ' : ''}due ${format(new Date(task.due_date), 'd MMM')}`}
                    </span>
                  )}
                </p>
                {task.description && <p className="break-words">{task.description}</p>}
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={finish.isPending}
                loading={finish.isPending && finish.variables === task.id}
                onClick={() => finish.mutate(task.id)}
              >
                Done
                <span className="sr-only">: {task.title}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
