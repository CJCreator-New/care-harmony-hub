import { useState } from 'react';
import { useNurseTasks, NurseTask } from '@/hooks/useNurseTasks';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CircleAlert, ListChecks, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { DataStatus } from '@/components/common/DataStatus';
import { toast } from 'sonner';

/** Search and filters appear once the list is too long to read at a glance. */
const FILTER_THRESHOLD = 5;

interface NurseTaskPanelProps {
  patientId?: string;
}

export function NurseTaskPanel({ patientId }: NurseTaskPanelProps) {
  const {
    tasks,
    loading,
    error,
    createTask,
    updateTaskStatus,
    deleteTask,
    filterTasks,
    getTaskStats,
    refetch,
  } = useNurseTasks(patientId);

  const [statusFilter, setStatusFilter] = useState<NurseTask['status'] | 'all'>('all');
  const [priorityFilter, setPriorityFilter] = useState<NurseTask['priority'] | 'all'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [newTask, setNewTask] = useState({
    title: '',
    description: '',
    priority: 'medium' as NurseTask['priority'],
    task_type: 'other' as NurseTask['task_type'],
    due_date: '',
  });

  const stats = getTaskStats();
  const filteredTasks = filterTasks({
    status: statusFilter,
    priority: priorityFilter,
    taskType: 'all',
    searchTerm,
  });

  const handleCreateTask = async () => {
    if (!newTask.title.trim()) {
      setTitleError(true);
      toast.error('Task title is required');
      return;
    }

    setIsCreating(true);
    try {
      await createTask({
        ...newTask,
        patient_id: patientId,
      });

      setNewTask({
        title: '',
        description: '',
        priority: 'medium',
        task_type: 'other',
        due_date: '',
      });
      setIsCreateOpen(false);
      toast.success('Task created');
    } catch (error: any) {
      toast.error(
        error?.message ? `Failed to create task: ${error.message}` : 'Failed to create task'
      );
    } finally {
      setIsCreating(false);
    }
  };

  const runOnTask = async (task: NurseTask, action: () => Promise<unknown>, failure: string) => {
    setBusyTaskId(task.id);
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error ? `${failure}: ${error.message}` : failure);
    } finally {
      setBusyTaskId(null);
    }
  };

  const isOverdue = (dueDate?: string) => {
    if (!dueDate) return false;
    return new Date(dueDate) < new Date();
  };

  const isLate = (task: NurseTask) => task.status !== 'completed' && isOverdue(task.due_date);
  // Overdue first, finished last; the order within each group is the hook's.
  const rank = (task: NurseTask) => (task.status === 'completed' ? 2 : isLate(task) ? 0 : 1);
  const sortedTasks = [...filteredTasks].sort((a, b) => rank(a) - rank(b));
  const isFiltered = statusFilter !== 'all' || priorityFilter !== 'all' || searchTerm !== '';
  const clearFilters = () => {
    setStatusFilter('all');
    setPriorityFilter('all');
    setSearchTerm('');
  };

  return (
    <section aria-labelledby="nurse-tasks-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="nurse-tasks-title" className="text-base font-semibold">
          My tasks
          {stats.overdue > 0 && (
            <span className="ml-2 text-sm font-medium text-destructive">
              {stats.overdue} overdue
            </span>
          )}
        </h2>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => refetch()}
            aria-label="Refresh my tasks"
          >
            <RefreshCw />
          </Button>
          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline">
                <Plus aria-hidden="true" />
                New task
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New task</DialogTitle>
                <DialogDescription>It is added to your own task list.</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="nurse-task-title">Title *</Label>
                  <Input
                    id="nurse-task-title"
                    value={newTask.title}
                    onChange={(e) => {
                      setNewTask({ ...newTask, title: e.target.value });
                      setTitleError(false);
                    }}
                    aria-required="true"
                    aria-invalid={titleError || undefined}
                    aria-describedby={titleError ? 'nurse-task-title-error' : undefined}
                  />
                  {titleError && (
                    <p id="nurse-task-title-error" className="text-sm text-destructive">
                      Enter a title for the task.
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nurse-task-description">Description</Label>
                  <Textarea
                    id="nurse-task-description"
                    value={newTask.description}
                    onChange={(e) => setNewTask({ ...newTask, description: e.target.value })}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="nurse-task-priority">Priority</Label>
                    <Select
                      value={newTask.priority}
                      onValueChange={(v) =>
                        setNewTask({ ...newTask, priority: v as NurseTask['priority'] })
                      }
                    >
                      <SelectTrigger id="nurse-task-priority">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">Low</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                        <SelectItem value="urgent">Urgent</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="nurse-task-type">Type</Label>
                    <Select
                      value={newTask.task_type}
                      onValueChange={(v) =>
                        setNewTask({ ...newTask, task_type: v as NurseTask['task_type'] })
                      }
                    >
                      <SelectTrigger id="nurse-task-type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="medication">Medication</SelectItem>
                        <SelectItem value="vital_check">Vital check</SelectItem>
                        <SelectItem value="patient_prep">Patient prep</SelectItem>
                        <SelectItem value="documentation">Documentation</SelectItem>
                        <SelectItem value="follow_up">Follow-up</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nurse-task-due">Due date and time</Label>
                  <Input
                    id="nurse-task-due"
                    type="datetime-local"
                    value={newTask.due_date}
                    onChange={(e) => setNewTask({ ...newTask, due_date: e.target.value })}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIsCreateOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleCreateTask} loading={isCreating}>
                  Create task
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <DataStatus
        isLoading={loading && tasks.length === 0}
        isError={!!error}
        resource="your tasks"
        onRetry={() => refetch()}
        loadingClassName="h-96 rounded-xl"
      >
        {(tasks.length > FILTER_THRESHOLD || isFiltered) && (
          <div className="mb-3 grid grid-cols-2 gap-2">
            <Input
              type="search"
              aria-label="Search my tasks"
              placeholder="Search my tasks"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="col-span-2"
            />
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
              <SelectTrigger aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="in_progress">In progress</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
              </SelectContent>
            </Select>
            <Select value={priorityFilter} onValueChange={(v) => setPriorityFilter(v as any)}>
              <SelectTrigger aria-label="Priority">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All priorities</SelectItem>
                <SelectItem value="urgent">Urgent</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {sortedTasks.length === 0 ? (
          <div className="surface">
            {isFiltered ? (
              <EmptyState
                icon={ListChecks}
                size="sm"
                title="No task matches these filters"
                action={
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={ListChecks}
                size="sm"
                title="No tasks assigned to you"
                description="Tasks from doctors and your own reminders appear here."
              />
            )}
          </div>
        ) : (
          <ul className="surface divide-y">
            {sortedTasks.map((task) => (
              <li key={task.id} className="space-y-1.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 break-words text-sm font-medium">{task.title}</p>
                  {(task.priority === 'urgent' || task.priority === 'high') && (
                    <Badge variant={task.priority === 'urgent' ? 'urgent' : 'outline'}>
                      {task.priority === 'urgent' ? 'Urgent' : 'High'}
                    </Badge>
                  )}
                </div>
                {task.description && (
                  <p className="break-words text-sm text-muted-foreground">{task.description}</p>
                )}
                {task.patient_name && (
                  <p className="break-words text-sm">
                    {task.patient_name}
                    {task.patient_mrn && (
                      <span className="identifier ml-2 text-muted-foreground">
                        {task.patient_mrn}
                      </span>
                    )}
                  </p>
                )}
                {task.due_date && task.status !== 'completed' && (
                  <p
                    className={
                      isLate(task)
                        ? 'flex items-center gap-1 text-sm font-medium text-destructive'
                        : 'text-sm text-muted-foreground'
                    }
                  >
                    {isLate(task) && <CircleAlert className="size-4" aria-hidden="true" />}
                    {isLate(task) ? 'Overdue, was due' : 'Due'}{' '}
                    {formatDistanceToNow(new Date(task.due_date), { addSuffix: true })}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {task.status === 'pending' && (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busyTaskId === task.id}
                      aria-label={`Start ${task.title}`}
                      onClick={() =>
                        runOnTask(
                          task,
                          () => updateTaskStatus(task.id, 'in_progress'),
                          'Task not started'
                        )
                      }
                    >
                      Start
                    </Button>
                  )}
                  {task.status === 'in_progress' && (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={busyTaskId === task.id}
                      aria-label={`Complete ${task.title}`}
                      onClick={() =>
                        runOnTask(
                          task,
                          () => updateTaskStatus(task.id, 'completed'),
                          'Task not completed'
                        )
                      }
                    >
                      Complete
                    </Button>
                  )}
                  {task.status !== 'pending' && (
                    <span className="text-sm text-muted-foreground">
                      {task.status === 'completed' ? 'Completed' : 'In progress'}
                    </span>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ml-auto"
                    aria-label={`Delete ${task.title}`}
                    disabled={busyTaskId === task.id}
                    onClick={() => runOnTask(task, () => deleteTask(task.id), 'Task not deleted')}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DataStatus>
    </section>
  );
}
