import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { EmptyState } from '@/components/ui/empty-state';
import { DataStatus } from '@/components/common/DataStatus';
import { ListChecks } from 'lucide-react';
import { useWorkflowAutomation, WorkflowTask } from '@/hooks/useWorkflowAutomation';
import { isTaskOverdue, TASK_STATUS, workflowTime } from './workflowTask';

const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

/** Only urgent and high are marked: the rest is the normal state. */
export function TaskPriorityBadge({ priority }: { priority: string }) {
  if (priority === 'urgent') return <Badge variant="urgent">Urgent</Badge>;
  if (priority === 'high') return <Badge variant="outline">High</Badge>;
  return null;
}

export function WorkflowOrchestrator() {
  const queryClient = useQueryClient();
  const [selectedTask, setSelectedTask] = useState<WorkflowTask | null>(null);
  const [taskStatus, setTaskStatus] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  const { myTasks, workflowRules, isLoading, updateTaskStatus, isUpdatingTask } =
    useWorkflowAutomation();

  const filteredTasks =
    myTasks?.filter((task) => {
      if (filterPriority !== 'all' && task.priority !== filterPriority) return false;
      if (filterStatus !== 'all' && task.status !== filterStatus) return false;
      return true;
    }) || [];

  const handleTaskStatusUpdate = () => {
    if (!selectedTask || !taskStatus) return;

    updateTaskStatus({
      taskId: selectedTask.id,
      status: taskStatus as WorkflowTask['status'],
      notes: taskNotes,
    });

    setSelectedTask(null);
    setTaskStatus('');
    setTaskNotes('');
  };

  const statusItems = Object.entries(TASK_STATUS).map(([value, label]) => (
    <SelectItem key={value} value={value}>
      {label}
    </SelectItem>
  ));

  return (
    <div className="space-y-8">
      <section aria-labelledby="workflow-tasks-title" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="workflow-tasks-title" className="text-base font-semibold">
              My workflow tasks
            </h2>
            {myTasks && (
              <p className="mt-1 text-sm text-muted-foreground">
                {filteredTasks.length === myTasks.length
                  ? `${myTasks.length} assigned to you.`
                  : `${filteredTasks.length} of ${myTasks.length} shown.`}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="w-40 space-y-1.5">
              <Label htmlFor="workflow-priority">Priority</Label>
              <Select value={filterPriority} onValueChange={setFilterPriority}>
                <SelectTrigger id="workflow-priority">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All priorities</SelectItem>
                  {PRIORITIES.map((priority) => (
                    <SelectItem key={priority} value={priority}>
                      {priority[0].toUpperCase() + priority.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-40 space-y-1.5">
              <Label htmlFor="workflow-status">Status</Label>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger id="workflow-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {statusItems}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <DataStatus
          isLoading={isLoading}
          isError={!isLoading && !myTasks}
          resource="your workflow tasks"
          onRetry={() => void queryClient.refetchQueries({ queryKey: ['workflow-tasks'] })}
          loadingClassName="h-40"
        >
          {filteredTasks.length === 0 ? (
            myTasks?.length ? (
              <EmptyState
                icon={ListChecks}
                title="No tasks match your filters"
                action={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setFilterPriority('all');
                      setFilterStatus('all');
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState icon={ListChecks} title="No workflow tasks assigned to you" />
            )
          ) : (
            <ul className="surface divide-y">
              {filteredTasks.map((task) => (
                <li
                  key={task.id}
                  className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 p-4"
                >
                  <div className="min-w-0 flex-1 basis-64 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="min-w-0 break-words text-sm font-semibold">{task.title}</h3>
                      <TaskPriorityBadge priority={task.priority} />
                    </div>
                    {task.description && (
                      <p className="max-w-measure break-words text-sm text-muted-foreground">
                        {task.description}
                      </p>
                    )}
                    <p className="text-sm text-muted-foreground">
                      {TASK_STATUS[task.status] ?? task.status}
                      {', '}
                      {isTaskOverdue(task) ? (
                        <span className="font-medium text-destructive">
                          overdue since {workflowTime(task.due_date)}
                        </span>
                      ) : task.due_date ? (
                        `due ${workflowTime(task.due_date)}`
                      ) : (
                        'no due time'
                      )}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Update ${task.title}`}
                    onClick={() => setSelectedTask(task)}
                  >
                    Update
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </DataStatus>
      </section>

      <section aria-labelledby="active-rules-title">
        <h2 id="active-rules-title" className="mb-3 text-base font-semibold">
          Active automation rules
        </h2>
        <DataStatus
          isLoading={isLoading}
          isError={!isLoading && !workflowRules}
          resource="automation rules"
          onRetry={() => void queryClient.refetchQueries({ queryKey: ['workflow-rules'] })}
        >
          {!workflowRules?.length ? (
            <p className="text-sm text-muted-foreground">No automation rules are active.</p>
          ) : (
            <ul className="surface divide-y">
              {workflowRules.map((rule) => (
                <li key={rule.id} className="space-y-1 p-4">
                  <h3 className="text-sm font-semibold">{rule.name}</h3>
                  {rule.description && (
                    <p className="max-w-measure text-sm text-muted-foreground">
                      {rule.description}
                    </p>
                  )}
                  <p className="break-words text-sm text-muted-foreground">
                    Runs {rule.actions.length} {rule.actions.length === 1 ? 'action' : 'actions'} on{' '}
                    <code className="font-mono">{rule.trigger_event}</code>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </DataStatus>
      </section>

      <Dialog open={!!selectedTask} onOpenChange={() => setSelectedTask(null)}>
        {selectedTask && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{selectedTask.title}</DialogTitle>
              <DialogDescription>
                {TASK_STATUS[selectedTask.status] ?? selectedTask.status}
                {selectedTask.due_date &&
                  `, ${isTaskOverdue(selectedTask) ? 'overdue since' : 'due'} ${workflowTime(selectedTask.due_date)}`}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {selectedTask.description && <p className="text-sm">{selectedTask.description}</p>}
              <div className="space-y-2">
                <Label htmlFor="workflow-new-status">New status</Label>
                <Select value={taskStatus} onValueChange={setTaskStatus}>
                  <SelectTrigger id="workflow-new-status">
                    <SelectValue placeholder="Choose a status" />
                  </SelectTrigger>
                  <SelectContent>{statusItems}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="workflow-notes">Notes (optional)</Label>
                <Textarea
                  id="workflow-notes"
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setSelectedTask(null)}>
                Cancel
              </Button>
              <Button
                onClick={handleTaskStatusUpdate}
                loading={isUpdatingTask}
                disabled={!taskStatus}
              >
                Update task
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
