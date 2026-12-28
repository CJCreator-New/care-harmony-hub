import { format } from 'date-fns';
import type { WorkflowTask } from '@/hooks/useWorkflowAutomation';

export const TASK_STATUS: Record<string, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const workflowTime = (value: string) => format(new Date(value), 'd MMM yyyy, HH:mm');

export const isTaskOverdue = (task: WorkflowTask) =>
  !!task.due_date &&
  new Date() > new Date(task.due_date) &&
  (task.status === 'pending' || task.status === 'in_progress');
