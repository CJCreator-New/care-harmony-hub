import { useState } from 'react';
import { format } from 'date-fns';
import { ListChecks, Search } from 'lucide-react';
import { toast } from 'sonner';

import { DataError } from '@/components/common/DataStatus';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { useQueryFailed } from '@/components/lab/useQueryFailed';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { SkeletonList } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkflowAutomation } from '@/hooks/useWorkflowAutomation';

const STATUS: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  pending: { label: 'Pending', variant: 'secondary' },
  in_progress: { label: 'In progress', variant: 'info' },
  completed: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
};

export function WorkflowTasks() {
  const [searchTerm, setSearchTerm] = useState('');
  const { hospital, primaryRole } = useAuth();
  const { roleTasks, isLoading, updateTaskStatus } = useWorkflowAutomation();
  const { failed, retry } = useQueryFailed(['workflow-tasks-role', primaryRole, hospital?.id]);

  const filteredTasks = roleTasks?.filter(
    (task) =>
      task.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      task.description?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const completeTask = async (taskId: string) => {
    try {
      await (updateTaskStatus as any).mutateAsync({ taskId, status: 'completed' });
      toast.success('Task completed');
    } catch {
      toast.error('Task not updated. Try again.');
    }
  };

  return (
    <section aria-label="Workflow tasks" className="space-y-4">
      <div className="relative max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          aria-label="Search tasks"
          placeholder="Task name or description"
          className="pl-9"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      {failed ? (
        <DataError resource="workflow tasks" onRetry={retry} />
      ) : isLoading ? (
        <div role="status" aria-label="Loading workflow tasks">
          <SkeletonList items={5} />
        </div>
      ) : !filteredTasks?.length ? (
        <div className="surface">
          {searchTerm ? (
            <EmptyState
              icon={Search}
              title="No tasks match"
              description={`Nothing found for "${searchTerm}".`}
              action={
                <Button variant="outline" onClick={() => setSearchTerm('')}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={ListChecks}
              title="No tasks"
              description="Tasks assigned to the pharmacy team show here."
            />
          )}
        </div>
      ) : (
        <ul className="surface divide-y text-sm">
          {filteredTasks.map((task) => {
            const status = STATUS[task.status] ?? {
              label: task.status,
              variant: 'outline' as const,
            };
            return (
              <li key={task.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <span className="w-24">
                  <PriorityBadge priority={task.priority} />
                </span>
                <div className="min-w-0 flex-1 basis-56 break-words">
                  <p className="font-medium">{task.title}</p>
                  <p className="text-muted-foreground">{task.description}</p>
                </div>
                <p className="text-muted-foreground">
                  {format(new Date(task.created_at), 'd MMM yyyy, HH:mm')}
                </p>
                <Badge variant={status.variant}>{status.label}</Badge>
                <div className="flex w-full sm:w-36 sm:justify-end">
                  {task.status !== 'completed' && (
                    <Button variant="outline" size="sm" onClick={() => completeTask(task.id)}>
                      Mark complete
                      <span className="sr-only">: {task.title}</span>
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
