import { useState } from 'react';
import { formatDistanceToNow, isPast } from 'date-fns';
import { Check, ListChecks } from 'lucide-react';
import { Link } from 'react-router-dom';

import { DataError } from '@/components/common/DataStatus';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonList } from '@/components/ui/skeleton';
import { toast, toastWithUndo } from '@/components/ui/sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useMyTasks, type MyTask } from '@/hooks/useMyTasks';
import { decideRouteAccess } from '@/modules/rbac';

/** My open tasks. One press completes a task; "Undo" in the message brings it back. */
export function TaskList() {
  const { data: tasks, isLoading, isError, refetch, setDone } = useMyTasks();
  const [saving, setSaving] = useState<string>();

  const change = async (task: MyTask, done: boolean) => {
    setSaving(task.id);
    try {
      await setDone({ id: task.id, done });
      if (done) toastWithUndo(`Done: ${task.title}`, () => void change(task, false));
    } catch {
      toast.error(done ? 'The task is still open' : 'The task is still marked as done', {
        description: 'The change was not saved. Try again.',
      });
    } finally {
      setSaving(undefined);
    }
  };

  return (
    <section aria-labelledby="my-tasks-heading" className="space-y-3">
      <h2 id="my-tasks-heading" className="text-base font-semibold">
        Waiting for you
      </h2>
      {isError ? (
        <DataError resource="your tasks" onRetry={() => void refetch()} />
      ) : isLoading || !tasks ? (
        <div role="status" aria-label="Loading tasks">
          <SkeletonList items={2} />
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          size="sm"
          title="You have no open tasks"
          description="Work that a colleague hands to you by name shows here."
        />
      ) : (
        <ul className="surface divide-y">
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              isSaving={saving === task.id}
              onDone={() => void change(task, true)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function TaskRow({
  task,
  isSaving,
  onDone,
}: {
  task: MyTask;
  isSaving: boolean;
  onDone: () => void;
}) {
  const { primaryRole } = useAuth();
  const { patient, assigned_by_profile: sender } = task;
  const isLate = !!task.due_date && isPast(new Date(task.due_date));
  const record = patient && `/patients/${patient.id}`;
  const canOpenRecord = !!record && decideRouteAccess(record, primaryRole).allowed;

  return (
    <li className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4">
      <div className="min-w-0 flex-1 basis-64 space-y-1 text-sm">
        <p className="flex flex-wrap items-center gap-2">
          <span className="break-words font-semibold">{task.title}</span>
          {['urgent', 'high'].includes(task.priority) && <PriorityBadge priority={task.priority} />}
        </p>
        {task.description && <p className="break-words">{task.description}</p>}
        {patient && (
          <p>
            {canOpenRecord ? (
              <Link to={record} className="font-medium text-primary underline underline-offset-4">
                {fullName(patient)}
              </Link>
            ) : (
              <span className="font-medium">{fullName(patient)}</span>
            )}{' '}
            <span className="identifier text-muted-foreground">{patient.mrn}</span>
          </p>
        )}
        <p className="text-muted-foreground">
          {sender && `${fullName(sender)}, `}
          {formatDistanceToNow(new Date(task.created_at), { addSuffix: true })}
          {task.due_date && (
            <span className={isLate ? 'font-medium text-destructive' : undefined}>
              {isLate ? '. Overdue, was due ' : '. Due '}
              {formatDistanceToNow(new Date(task.due_date), { addSuffix: true })}
            </span>
          )}
        </p>
      </div>
      <Button variant="outline" loading={isSaving} onClick={onDone}>
        <Check aria-hidden="true" />
        Done <span className="sr-only">: {task.title}</span>
      </Button>
    </li>
  );
}
