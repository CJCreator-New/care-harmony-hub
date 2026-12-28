import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { DataError } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonList } from '@/components/ui/skeleton';
import { ChevronDown, ListChecks, SearchX } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface EnhancedTaskManagementProps {
  patientId?: string;
}

export function EnhancedTaskManagement({ patientId }: EnhancedTaskManagementProps = {}) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('due_date');
  const [patientIdFilter, setPatientIdFilter] = useState<string>(patientId || 'all');

  // Update filter when patientId prop changes
  useEffect(() => {
    if (patientId) {
      setPatientIdFilter(patientId);
    }
  }, [patientId]);

  // Task templates for common consultation outcomes
  const taskTemplates = [
    {
      id: 'follow_up',
      title: 'Follow-up Consultation',
      description: 'Schedule and conduct follow-up consultation',
      priority: 'medium',
      task_type: 'follow_up',
    },
    {
      id: 'lab_review',
      title: 'Review Lab Results',
      description: 'Review and interpret laboratory test results',
      priority: 'high',
      task_type: 'lab_review',
    },
    {
      id: 'medication_review',
      title: 'Medication Review',
      description: 'Review patient medications and potential interactions',
      priority: 'medium',
      task_type: 'medication_review',
    },
    {
      id: 'referral_followup',
      title: 'Referral Follow-up',
      description: 'Follow up on specialist referral and patient progress',
      priority: 'medium',
      task_type: 'referral_followup',
    },
    {
      id: 'vital_signs',
      title: 'Monitor Vital Signs',
      description: 'Monitor and track patient vital signs over time',
      priority: 'low',
      task_type: 'monitoring',
    },
    {
      id: 'patient_education',
      title: 'Patient Education',
      description: 'Provide patient education on condition and treatment',
      priority: 'medium',
      task_type: 'education',
    },
    {
      id: 'prescription_renewal',
      title: 'Prescription Renewal',
      description: 'Review and renew patient prescriptions as needed',
      priority: 'medium',
      task_type: 'prescription',
    },
    {
      id: 'chronic_care',
      title: 'Chronic Condition Management',
      description: 'Manage ongoing care for chronic conditions',
      priority: 'medium',
      task_type: 'chronic_care',
    },
  ];

  // Get unique patients with tasks for filter dropdown
  const { data: patientsWithTasks = [] } = useQuery({
    queryKey: ['task-patients', profile?.user_id],
    queryFn: async () => {
      if (!profile?.user_id) return [];

      const { data, error } = await supabase
        .from('task_assignments')
        .select(
          `
          patient_id,
          patient:patients(id, first_name, last_name, mrn)
        `
        )
        .eq('assigned_to', profile.user_id)
        .not('patient_id', 'is', null);

      if (error) throw error;

      // Get unique patients
      const uniquePatients = data.reduce((acc: any[], item: any) => {
        const p = Array.isArray(item.patient) ? item.patient[0] : item.patient;
        if (p && !acc.find((x: any) => x.id === p.id)) {
          acc.push(p);
        }
        return acc;
      }, []);

      return uniquePatients;
    },
    enabled: !!profile?.user_id,
  });

  const {
    data: tasks = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: [
      'enhanced-tasks',
      profile?.user_id,
      priorityFilter,
      statusFilter,
      sortBy,
      patientIdFilter,
    ],
    queryFn: async () => {
      if (!profile?.user_id) return [];

      let query = supabase
        .from('task_assignments')
        .select(
          `
          *,
          patient:patients(first_name, last_name, mrn),
          assigned_by_profile:profiles!task_assignments_assigned_by_fkey(first_name, last_name)
        `
        )
        .eq('assigned_to', profile.user_id);

      if (priorityFilter !== 'all') {
        query = query.eq('priority', priorityFilter);
      }

      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }

      if (patientIdFilter !== 'all') {
        query = query.eq('patient_id', patientIdFilter);
      }

      query = query.order(sortBy, { ascending: sortBy === 'due_date' });

      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.user_id,
  });

  const updateTaskStatus = useMutation({
    mutationFn: async ({ taskId, status }: { taskId: string; status: string }) => {
      const { error } = await supabase
        .from('task_assignments')
        .update({
          status,
          completed_at: status === 'completed' ? new Date().toISOString() : null,
        })
        .eq('id', taskId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['enhanced-tasks'] });
      toast({ title: 'Task status updated' });
    },
  });

  const createTaskFromTemplate = useMutation({
    mutationFn: async (templateId: string) => {
      const template = taskTemplates.find((t) => t.id === templateId);
      if (!template || !profile?.user_id) throw new Error('Template not found');

      const taskData = {
        title: template.title,
        description: template.description,
        priority: template.priority,
        status: 'pending',
        task_type: template.task_type,
        assigned_to: profile.user_id,
        created_by: profile.user_id,
        patient_id: patientIdFilter !== 'all' ? patientIdFilter : null,
      };

      const { error } = await supabase.from('task_assignments').insert(taskData);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['enhanced-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['task-patients'] });
      toast({ title: 'Task created from template' });
    },
  });

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'urgent':
        return 'destructive';
      case 'high':
        return 'warning';
      default:
        return 'secondary';
    }
  };

  const isOverdue = (dueDate: string) => {
    return new Date(dueDate) < new Date();
  };

  const pendingCount = tasks.filter((t) => t.status === 'pending').length;
  const inProgressCount = tasks.filter((t) => t.status === 'in_progress').length;
  const overdueCount = tasks.filter(
    (t) => t.status !== 'completed' && isOverdue(t.due_date)
  ).length;

  // The query above is filtered, so remember what the last unfiltered result said. Filters stay in
  // reach whenever one is set, even when it matches nothing.
  const homePatient = patientId || 'all';
  const isFiltered =
    priorityFilter !== 'all' || statusFilter !== 'all' || patientIdFilter !== homePatient;
  const [hasTasks, setHasTasks] = useState(false);
  useEffect(() => {
    if (!isFiltered && !isLoading && !isError) setHasTasks(tasks.length > 0);
  }, [isFiltered, isLoading, isError, tasks.length]);
  const clearFilters = () => {
    setPriorityFilter('all');
    setStatusFilter('all');
    setPatientIdFilter(homePatient);
  };

  const filters = [
    {
      label: 'Priority',
      value: priorityFilter,
      onChange: setPriorityFilter,
      options: [
        ['all', 'All priorities'],
        ['urgent', 'Urgent'],
        ['high', 'High'],
        ['medium', 'Medium'],
        ['low', 'Low'],
      ],
    },
    {
      label: 'Status',
      value: statusFilter,
      onChange: setStatusFilter,
      options: [
        ['all', 'All statuses'],
        ['pending', 'Pending'],
        ['in_progress', 'In progress'],
        ['completed', 'Completed'],
      ],
    },
    {
      label: 'Patient',
      value: patientIdFilter,
      onChange: setPatientIdFilter,
      options: [
        ['all', 'All patients'],
        ...patientsWithTasks.map((patient: any) => [
          patient.id,
          `${patient.first_name} ${patient.last_name} (${patient.mrn})`,
        ]),
      ],
    },
    {
      label: 'Sort by',
      value: sortBy,
      onChange: setSortBy,
      options: [
        ['due_date', 'Due date'],
        ['priority', 'Priority'],
        ['created_at', 'Created date'],
      ],
    },
  ];

  return (
    <section aria-labelledby="my-tasks-heading" className="surface space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 id="my-tasks-heading" className="text-base font-semibold">
            My tasks
          </h2>
          {!isLoading && !isError && tasks.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              {pendingCount} pending, {inProgressCount} in progress
              {overdueCount > 0 && <Badge variant="destructive">{overdueCount} overdue</Badge>}
            </p>
          )}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" loading={createTaskFromTemplate.isPending}>
              Create Task
              <ChevronDown aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            {taskTemplates.map((template) => (
              <DropdownMenuItem
                key={template.id}
                onClick={() => createTaskFromTemplate.mutate(template.id)}
                disabled={createTaskFromTemplate.isPending}
              >
                <div className="flex flex-col">
                  <span className="font-medium">{template.title}</span>
                  <span className="text-xs text-muted-foreground">{template.description}</span>
                </div>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {(createTaskFromTemplate.isError || updateTaskStatus.isError) && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {createTaskFromTemplate.isError
            ? 'The task was not created. Try again.'
            : 'The task was not updated. Try again.'}
        </p>
      )}

      {(hasTasks || isFiltered) && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(8.5rem,100%),1fr))] gap-2">
          {filters.map((filter) => (
            <Select key={filter.label} value={filter.value} onValueChange={filter.onChange}>
              <SelectTrigger aria-label={filter.label} className="min-w-0">
                <SelectValue placeholder={filter.label} />
              </SelectTrigger>
              <SelectContent>
                {filter.options.map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}
        </div>
      )}

      {isError ? (
        <DataError resource="your tasks" onRetry={() => refetch()} />
      ) : isLoading ? (
        <div role="status" aria-label="Loading tasks">
          <SkeletonList items={3} />
        </div>
      ) : tasks.length === 0 ? (
        isFiltered ? (
          <EmptyState
            icon={SearchX}
            title="No tasks match these filters"
            size="sm"
            action={
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={ListChecks}
            title={patientId ? 'You have no tasks for this patient' : 'You have no tasks'}
            description="Tasks assigned to you appear here. Use Create Task to add one."
            size="sm"
          />
        )
      ) : (
        <ul className="divide-y border-t">
          {tasks.map((task: any) => {
            const overdue = task.status !== 'completed' && isOverdue(task.due_date);
            const patientName = task.patient
              ? `${task.patient.first_name} ${task.patient.last_name}`
              : null;
            const isUpdating =
              updateTaskStatus.isPending && updateTaskStatus.variables?.taskId === task.id;
            const buttonContext = (
              <span className="sr-only">
                {' '}
                {task.title}
                {patientName && ` for ${patientName}`}
              </span>
            );
            return (
              <li
                key={task.id}
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-4 last:pb-0"
              >
                <div className="min-w-0 flex-1 basis-56 space-y-1 text-sm">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{task.title}</span>
                    <Badge variant={getPriorityColor(task.priority)}>{task.priority}</Badge>
                    {task.status === 'in_progress' && <Badge variant="info">In progress</Badge>}
                    {task.auto_assigned && <Badge variant="outline">Auto-assigned</Badge>}
                  </p>
                  {task.patient && (
                    <p>
                      {patientName}{' '}
                      <span className="identifier text-muted-foreground">{task.patient.mrn}</span>
                    </p>
                  )}
                  {task.description && <p className="text-muted-foreground">{task.description}</p>}
                  <p className="text-muted-foreground">
                    <span className={overdue ? 'font-medium text-destructive' : undefined}>
                      {overdue && 'Overdue. '}
                      Due {formatDistanceToNow(new Date(task.due_date), { addSuffix: true })}
                    </span>
                    {task.assigned_by_profile &&
                      `, assigned by ${task.assigned_by_profile.first_name} ${task.assigned_by_profile.last_name}`}
                  </p>
                </div>
                {task.status === 'pending' && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={isUpdating}
                    onClick={() =>
                      updateTaskStatus.mutate({ taskId: task.id, status: 'in_progress' })
                    }
                  >
                    Start
                    {buttonContext}
                  </Button>
                )}
                {task.status === 'in_progress' && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={isUpdating}
                    onClick={() =>
                      updateTaskStatus.mutate({ taskId: task.id, status: 'completed' })
                    }
                  >
                    Complete
                    {buttonContext}
                  </Button>
                )}
                {task.status === 'completed' && <Badge variant="success">Completed</Badge>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
