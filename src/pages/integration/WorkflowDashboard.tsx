import { useState } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { DataStatus, StatValue } from '@/components/common/DataStatus';
import { AlertTriangle, MessageSquare } from 'lucide-react';
import {
  TaskPriorityBadge,
  WorkflowOrchestrator,
} from '@/components/integration/WorkflowOrchestrator';
import { TASK_STATUS, workflowTime } from '@/components/integration/workflowTask';
import { useWorkflowAutomation } from '@/hooks/useWorkflowAutomation';
import { useCrossRoleCommunication } from '@/hooks/useCrossRoleCommunication';
import { WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { useAuth } from '@/contexts/AuthContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { ROLE_INFO, type UserRole } from '@/types/rbac';
import { subDays } from 'date-fns';
import { toast } from 'sonner';

type WorkflowActionFailureRecord = {
  id: string;
  workflow_event_id: string;
  action_type: string;
  error_message: string;
  retry_attempts: number;
  created_at: string;
  resolved: boolean;
  resolved_at?: string | null;
  event_type?: string | null;
};

const WORKFLOW_EVENT_LIST = Object.values(WORKFLOW_EVENT_TYPES);

const TIMEFRAMES = [
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
];

/** Overdue tasks and messages shown before "Show all". */
const FIRST_PAGE = 8;

const TEAM_NOTICES = [
  {
    title: 'Emergency broadcast',
    to: 'doctors and nurses',
    roles: ['doctor', 'nurse'],
    message: 'Urgent: All hands on deck for emergency case',
  },
  {
    title: 'Pharmacy alert',
    to: 'pharmacists',
    roles: ['pharmacist'],
    message: 'New medication order requires review',
  },
  {
    title: 'Lab notification',
    to: 'lab technicians',
    roles: ['lab_technician'],
    message: 'Priority lab results pending',
  },
  {
    title: 'Front desk alert',
    to: 'receptionists',
    roles: ['receptionist'],
    message: 'Patient check-in queue backup',
  },
];

const roleLabel = (role: string | undefined) =>
  ROLE_INFO[role as UserRole]?.label ?? role?.replace(/_/g, ' ') ?? 'Unassigned';

export function WorkflowDashboard() {
  const { profile, hospital } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedTimeframe, setSelectedTimeframe] = useState('7d');
  const [showAllOverdue, setShowAllOverdue] = useState(false);
  const [showAllMessages, setShowAllMessages] = useState(false);
  const queryClient = useQueryClient();

  const {
    myTasks,
    isLoading: tasksLoading,
    getWorkflowMetrics,
    getOverdueTasks,
  } = useWorkflowAutomation();

  const {
    messages,
    isLoading: messagesLoading,
    unreadCount,
    markAsRead,
    getUrgentMessages,
    sendBulkNotification,
    isSendingBulk,
  } = useCrossRoleCommunication();

  const metricsQuery = getWorkflowMetrics();
  const metrics = metricsQuery.data;
  const overdueQuery = getOverdueTasks();
  const overdueTasks = overdueQuery.data ?? [];

  const failuresQuery = useQuery({
    queryKey: ['workflow-action-failures', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return [];
      const { data, error } = await supabase
        .from('workflow_action_failures')
        .select('*')
        .eq('hospital_id', hospital.id)
        .eq('resolved', false)
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) throw error;
      const failures = (data || []) as WorkflowActionFailureRecord[];
      const eventIds = Array.from(
        new Set(failures.map((failure) => failure.workflow_event_id).filter(Boolean))
      );

      if (eventIds.length === 0) {
        return failures;
      }

      const { data: workflowEvents, error: workflowEventsError } = await supabase
        .from('workflow_events')
        .select('id, event_type')
        .in('id', eventIds);

      if (workflowEventsError) throw workflowEventsError;

      const eventTypeById = new Map(
        ((workflowEvents || []) as Array<{ id: string; event_type: string }>).map((event) => [
          event.id,
          event.event_type,
        ])
      );

      return failures.map((failure) => ({
        ...failure,
        event_type: eventTypeById.get(failure.workflow_event_id) ?? null,
      }));
    },
    enabled: !!hospital?.id,
  });

  const actionFailures = failuresQuery.data ?? [];

  const queueDepthQuery = useQuery({
    queryKey: ['workflow-queue-depth', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return { prescriptionQueue: 0, labQueue: 0 };

      const [prescriptionQueueResult, labQueueResult] = await Promise.all([
        supabase
          .from('prescription_queue')
          .select('id', { count: 'exact', head: true })
          .eq('hospital_id', hospital.id),
        supabase
          .from('lab_orders')
          .select('id', { count: 'exact', head: true })
          .eq('hospital_id', hospital.id),
      ]);

      const failed = prescriptionQueueResult.error ?? labQueueResult.error;
      if (failed) throw failed;

      return {
        prescriptionQueue: prescriptionQueueResult.count || 0,
        labQueue: labQueueResult.count || 0,
      };
    },
    enabled: !!hospital?.id,
  });

  const queueDepth = queueDepthQuery.data;

  const analyticsQuery = useQuery({
    queryKey: ['workflow-analytics', hospital?.id, selectedTimeframe],
    queryFn: async () => {
      if (!hospital?.id) {
        return {
          ruleCoveragePercent: 0,
          coveredEvents: 0,
          missingEvents: [] as string[],
          totalEvents: 0,
          totalFailures: 0,
          failureRate: 0,
          topEvents: [] as Array<{ eventType: string; count: number }>,
          topFailures: [] as Array<{ actionType: string; eventType: string; count: number }>,
        };
      }

      const timeframeDays = selectedTimeframe === '7d' ? 7 : selectedTimeframe === '30d' ? 30 : 90;
      const fromDate = subDays(new Date(), timeframeDays).toISOString();

      const [rulesResult, eventsResult, failuresResult] = await Promise.all([
        supabase
          .from('workflow_rules')
          .select('trigger_event, active')
          .eq('hospital_id', hospital.id)
          .eq('active', true),
        supabase
          .from('workflow_events')
          .select('id, event_type, created_at')
          .eq('hospital_id', hospital.id)
          .gte('created_at', fromDate),
        supabase
          .from('workflow_action_failures')
          .select('workflow_event_id, action_type, created_at')
          .eq('hospital_id', hospital.id)
          .gte('created_at', fromDate),
      ]);

      if (rulesResult.error) throw rulesResult.error;
      if (eventsResult.error) throw eventsResult.error;
      if (failuresResult.error) throw failuresResult.error;

      const activeRules = rulesResult.data || [];
      const workflowEvents = (eventsResult.data || []) as Array<{ id: string; event_type: string }>;
      const failures = (failuresResult.data || []) as Array<{
        workflow_event_id: string;
        action_type: string;
      }>;

      const coveredEvents = new Set(
        activeRules.map((rule: { trigger_event: string }) => rule.trigger_event)
      );
      const missingEvents = WORKFLOW_EVENT_LIST.filter(
        (eventType) => !coveredEvents.has(eventType)
      );
      const eventTypeById = new Map(workflowEvents.map((event) => [event.id, event.event_type]));

      const eventCounts = new Map<string, number>();
      for (const event of workflowEvents) {
        eventCounts.set(event.event_type, (eventCounts.get(event.event_type) || 0) + 1);
      }

      const failureCounts = new Map<string, number>();
      for (const failure of failures) {
        const eventType = eventTypeById.get(failure.workflow_event_id) ?? 'unknown';
        const key = `${failure.action_type}|||${eventType}`;
        failureCounts.set(key, (failureCounts.get(key) || 0) + 1);
      }

      return {
        ruleCoveragePercent: Math.round((coveredEvents.size / WORKFLOW_EVENT_LIST.length) * 100),
        coveredEvents: coveredEvents.size,
        missingEvents,
        totalEvents: workflowEvents.length,
        totalFailures: failures.length,
        failureRate:
          workflowEvents.length > 0 ? (failures.length / workflowEvents.length) * 100 : 0,
        topEvents: Array.from(eventCounts.entries())
          .map(([eventType, count]) => ({ eventType, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5),
        topFailures: Array.from(failureCounts.entries())
          .map(([key, count]) => {
            const [actionType, eventType] = key.split('|||');
            return { actionType, eventType, count };
          })
          .sort((a, b) => b.count - a.count)
          .slice(0, 5),
      };
    },
    enabled: !!hospital?.id,
  });

  const markFailureResolved = async (failureId: string) => {
    const { error } = await supabase
      .from('workflow_action_failures')
      .update({ resolved: true, resolved_at: new Date().toISOString() })
      .eq('id', failureId);

    if (error) {
      console.error('Failed to resolve workflow action failure:', error);
      toast.error('Failure not marked as resolved', { description: error.message });
      return;
    }

    queryClient.invalidateQueries({ queryKey: ['workflow-action-failures'] });
  };

  const urgentMessages = getUrgentMessages();
  // These hooks return no error flag: loaded without data means the read failed.
  const tasksFailed = !myTasks && !tasksLoading;
  const messagesFailed = !messages && !messagesLoading;
  const analyticsSummary = analyticsQuery.data ?? {
    ruleCoveragePercent: 0,
    coveredEvents: 0,
    missingEvents: [] as string[],
    totalEvents: 0,
    totalFailures: 0,
    failureRate: 0,
    topEvents: [] as Array<{ eventType: string; count: number }>,
    topFailures: [] as Array<{ actionType: string; eventType: string; count: number }>,
  };

  // Calculate dashboard metrics
  const getDashboardMetrics = () => {
    const now = new Date();
    const timeframeDays = selectedTimeframe === '7d' ? 7 : selectedTimeframe === '30d' ? 30 : 90;
    const startDate = subDays(now, timeframeDays);

    const completedTasks =
      myTasks?.filter(
        (task) =>
          task.status === 'completed' && new Date(task.completed_at || task.updated_at) >= startDate
      ).length || 0;

    const totalTasks =
      myTasks?.filter((task) => new Date(task.created_at) >= startDate).length || 0;

    const completedTasksWithTime = myTasks?.filter((task) => task.completed_at) ?? [];
    const totalCompletionMs = completedTasksWithTime.reduce((acc, task) => {
      const created = new Date(task.created_at);
      const completed = new Date(task.completed_at!);
      return acc + (completed.getTime() - created.getTime());
    }, 0);
    const avgCompletionTime =
      completedTasksWithTime.length > 0
        ? totalCompletionMs / completedTasksWithTime.length / (1000 * 60 * 60)
        : 0;

    return {
      completedTasks,
      totalTasks,
      completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
      avgCompletionTime: completedTasksWithTime.length
        ? `${Math.round(avgCompletionTime * 10) / 10} h`
        : 'No data',
    };
  };

  const dashboardMetrics = getDashboardMetrics();

  const refetch = (key: string) => void queryClient.refetchQueries({ queryKey: [key] });

  const workWaiting = [
    overdueQuery.data &&
      `${overdueTasks.length} overdue ${overdueTasks.length === 1 ? 'task' : 'tasks'}`,
    failuresQuery.data &&
      `${actionFailures.length} failed ${actionFailures.length === 1 ? 'action' : 'actions'} to resolve`,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Workflow Dashboard"
          description={workWaiting ? `${workWaiting}.` : '\u00a0'}
        />

        {activeTab !== 'communication' && (
          <DataStatus
            isLoading={messagesLoading}
            isError={messagesFailed}
            resource="messages"
            onRetry={() => refetch('communication-messages')}
            loadingClassName="h-[4.125rem] touch:h-[4.875rem]"
          >
            <Alert
              variant={urgentMessages.length > 0 ? 'destructive' : 'default'}
              role={urgentMessages.length > 0 ? 'alert' : 'status'}
              className="[&>svg]:top-1/2 [&>svg]:-translate-y-1/2"
            >
              {urgentMessages.length > 0 ? <AlertTriangle /> : <MessageSquare />}
              <AlertDescription className="flex items-center justify-between gap-4">
                {urgentMessages.length > 0 ? (
                  <span className="font-semibold">
                    {urgentMessages.length} urgent{' '}
                    {urgentMessages.length === 1 ? 'message needs' : 'messages need'} immediate
                    attention
                  </span>
                ) : (
                  <span>
                    {unreadCount
                      ? `${unreadCount} unread ${unreadCount === 1 ? 'message' : 'messages'}, none urgent`
                      : 'No unread messages'}
                  </span>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  aria-label="Read messages"
                  onClick={() => setActiveTab('communication')}
                >
                  Read
                </Button>
              </AlertDescription>
            </Alert>
          </DataStatus>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="orchestrator">My tasks</TabsTrigger>
            <TabsTrigger value="communication">Messages</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="load-in-order space-y-8">
            <div className="grid items-start gap-8 max-lg:load-in-order lg:grid-cols-2 lg:gap-6">
              <section aria-labelledby="overdue-title" className="min-w-0">
                <h2 id="overdue-title" className="mb-3 text-base font-semibold">
                  Overdue tasks
                </h2>
                <DataStatus
                  isLoading={overdueQuery.isLoading}
                  isError={overdueQuery.isError}
                  resource="overdue tasks"
                  onRetry={() => void overdueQuery.refetch()}
                  loadingClassName="h-32"
                >
                  {overdueTasks.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No tasks are overdue.</p>
                  ) : (
                    <>
                      <ul className="surface divide-y">
                        {overdueTasks
                          .slice(0, showAllOverdue ? undefined : FIRST_PAGE)
                          .map((task) => (
                            <li key={task.id} className="space-y-1 p-4">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="min-w-0 break-words text-sm font-semibold">
                                  {task.title}
                                </h3>
                                <TaskPriorityBadge priority={task.priority} />
                              </div>
                              <p className="text-sm text-muted-foreground">
                                {roleLabel(task.assigned_role)},{' '}
                                <span className="text-destructive">
                                  overdue since {workflowTime(task.due_date)}
                                </span>
                              </p>
                            </li>
                          ))}
                      </ul>
                      {!showAllOverdue && overdueTasks.length > FIRST_PAGE && (
                        <Button
                          variant="ghost"
                          className="mt-2"
                          onClick={() => setShowAllOverdue(true)}
                        >
                          Show all {overdueTasks.length}
                        </Button>
                      )}
                    </>
                  )}
                </DataStatus>
              </section>

              <section aria-labelledby="failures-title" className="min-w-0">
                <h2 id="failures-title" className="mb-3 text-base font-semibold">
                  Failed actions to resolve
                </h2>
                <DataStatus
                  isLoading={failuresQuery.isLoading}
                  isError={failuresQuery.isError}
                  resource="failed workflow actions"
                  onRetry={() => void failuresQuery.refetch()}
                  loadingClassName="h-32"
                >
                  {actionFailures.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No unresolved workflow action failures.
                    </p>
                  ) : (
                    <ul className="surface divide-y">
                      {actionFailures.map((failure) => (
                        <li
                          key={failure.id}
                          className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 p-4"
                        >
                          <div className="min-w-0 flex-1 basis-56 space-y-1">
                            <p className="break-words text-sm font-medium">
                              {failure.error_message}
                            </p>
                            <p className="break-words text-sm text-muted-foreground">
                              <code className="font-mono">{failure.action_type}</code>
                              {' on '}
                              <code className="font-mono">
                                {failure.event_type || failure.workflow_event_id}
                              </code>
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {workflowTime(failure.created_at)}. Retries: {failure.retry_attempts}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void markFailureResolved(failure.id)}
                          >
                            Mark resolved
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </DataStatus>
              </section>
            </div>

            <section aria-labelledby="activity-title">
              <h2 id="activity-title" className="mb-3 text-base font-semibold">
                Your recent activity
              </h2>
              <DataStatus
                isLoading={tasksLoading || messagesLoading}
                isError={tasksFailed || messagesFailed}
                resource="recent activity"
                onRetry={() => {
                  refetch('workflow-tasks');
                  refetch('communication-messages');
                }}
                loadingClassName="h-32"
              >
                {!myTasks?.length && !messages?.length ? (
                  <p className="text-sm text-muted-foreground">No recent activity.</p>
                ) : (
                  <ul className="surface divide-y">
                    {myTasks?.slice(0, 5).map((task) => (
                      <li
                        key={task.id}
                        className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-4 py-3 text-sm"
                      >
                        <span className="min-w-0 break-words">
                          <span className="font-medium">{task.title}</span>
                          <span className="text-muted-foreground">
                            , {(TASK_STATUS[task.status] ?? task.status).toLowerCase()}
                          </span>
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                          {workflowTime(task.updated_at)}
                        </span>
                      </li>
                    ))}
                    {messages?.slice(0, 3).map((message) => (
                      <li
                        key={message.id}
                        className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-4 py-3 text-sm"
                      >
                        <span className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="min-w-0 break-words">
                            <span className="font-medium">{message.subject}</span>
                            <span className="text-muted-foreground">
                              , message{message.sender_name && ` from ${message.sender_name}`}
                            </span>
                          </span>
                          {!message.read && <Badge>New</Badge>}
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                          {workflowTime(message.created_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </DataStatus>
            </section>

            <StatGroup aria-label="Queues">
              <Stat
                label="Prescription queue"
                value={
                  <StatValue
                    isLoading={queueDepthQuery.isLoading}
                    isError={queueDepthQuery.isError}
                    value={queueDepth?.prescriptionQueue}
                    resource="Prescription queue"
                  />
                }
                hint="All statuses"
              />
              <Stat
                label="Lab orders"
                value={
                  <StatValue
                    isLoading={queueDepthQuery.isLoading}
                    isError={queueDepthQuery.isError}
                    value={queueDepth?.labQueue}
                    resource="Lab orders"
                  />
                }
                hint="All statuses"
              />
            </StatGroup>
          </TabsContent>

          <TabsContent value="orchestrator">
            <WorkflowOrchestrator />
          </TabsContent>

          <TabsContent
            value="communication"
            className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-6"
          >
            <section aria-labelledby="messages-title" className="min-w-0">
              <h2 id="messages-title" className="text-base font-semibold">
                Messages from other roles
              </h2>
              {!!messages?.length && (
                <p className="mt-1 text-sm text-muted-foreground">
                  {unreadCount ?? 0} unread, {urgentMessages.length} urgent.
                </p>
              )}
              <div className="mt-3">
                <DataStatus
                  isLoading={messagesLoading}
                  isError={messagesFailed}
                  resource="messages"
                  onRetry={() => refetch('communication-messages')}
                  loadingClassName="h-48"
                >
                  {!messages?.length ? (
                    <EmptyState icon={MessageSquare} title="No messages yet" />
                  ) : (
                    <>
                      <ul className="surface divide-y">
                        {messages
                          .slice(0, showAllMessages ? undefined : FIRST_PAGE)
                          .map((message) => (
                            <li
                              key={message.id}
                              className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 p-4"
                            >
                              <div className="min-w-0 flex-1 basis-64 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="min-w-0 break-words text-sm font-semibold">
                                    {message.subject}
                                  </h3>
                                  {!message.read && <Badge>New</Badge>}
                                  {message.priority === 'urgent' && (
                                    <Badge variant="emergency">Urgent</Badge>
                                  )}
                                  {message.priority === 'high' && (
                                    <Badge variant="warning">High</Badge>
                                  )}
                                </div>
                                <p className="max-w-measure break-words text-sm">
                                  {message.content}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {[message.sender_name, roleLabel(message.sender_role)]
                                    .filter(Boolean)
                                    .join(', ')}
                                  , {workflowTime(message.created_at)}
                                </p>
                              </div>
                              {!message.read && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  aria-label={`Mark ${message.subject} as read`}
                                  onClick={() => markAsRead(message.id)}
                                >
                                  Mark as read
                                </Button>
                              )}
                            </li>
                          ))}
                      </ul>
                      {!showAllMessages && messages.length > FIRST_PAGE && (
                        <Button
                          variant="ghost"
                          className="mt-2"
                          onClick={() => setShowAllMessages(true)}
                        >
                          Show all {messages.length}
                        </Button>
                      )}
                    </>
                  )}
                </DataStatus>
              </div>
            </section>

            <section aria-labelledby="notify-title" className="min-w-0">
              <h2 id="notify-title" className="text-base font-semibold">
                Notify a team
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                The message goes to everyone in the role as soon as you press Send.
              </p>
              <ul className="surface mt-3 divide-y">
                {TEAM_NOTICES.map((notice) => (
                  <li key={notice.title} className="flex items-start justify-between gap-4 p-4">
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-sm font-semibold">{notice.title}</h3>
                      <p className="text-sm text-muted-foreground">
                        To {notice.to}: “{notice.message}”
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Send ${notice.title.toLowerCase()}`}
                      disabled={isSendingBulk}
                      onClick={() =>
                        sendBulkNotification({
                          recipientRoles: notice.roles,
                          message: {
                            message_type: 'workflow_notification',
                            subject: 'Workflow Update',
                            content: notice.message,
                            priority: 'medium',
                          },
                        })
                      }
                    >
                      Send
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          </TabsContent>

          <TabsContent value="analytics" className="space-y-8">
            <SegmentedControl
              label="Time window"
              value={selectedTimeframe}
              onValueChange={setSelectedTimeframe}
              options={TIMEFRAMES}
            />

            <DataStatus
              isLoading={analyticsQuery.isLoading}
              isError={analyticsQuery.isError}
              resource="workflow analytics"
              onRetry={() => void analyticsQuery.refetch()}
              loadingClassName="h-64"
            >
              <div className="grid items-start gap-6 lg:grid-cols-2">
                <section aria-labelledby="failure-rate-title" className="surface min-w-0 p-5">
                  <h2 id="failure-rate-title" className="text-sm font-semibold">
                    Workflow failure rate
                  </h2>
                  <p className="mt-2 text-2xl font-semibold tabular-nums">
                    {analyticsSummary.failureRate.toFixed(1)}%
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {analyticsSummary.totalFailures} failed actions, {analyticsSummary.totalEvents}{' '}
                    workflow events.
                  </p>
                </section>

                <section aria-labelledby="coverage-title" className="surface min-w-0 p-5">
                  <h2 id="coverage-title" className="text-sm font-semibold">
                    Workflow rule coverage
                  </h2>
                  <p className="mt-2 text-2xl font-semibold tabular-nums">
                    {analyticsSummary.ruleCoveragePercent}%
                  </p>
                  <p className="mt-1 break-words text-sm text-muted-foreground">
                    {analyticsSummary.missingEvents.length === 0
                      ? 'All current events covered.'
                      : `No active rule for ${analyticsSummary.missingEvents.length} events: ${analyticsSummary.missingEvents.join(', ')}.`}
                  </p>
                </section>

                <section aria-labelledby="top-failures-title" className="min-w-0">
                  <h2 id="top-failures-title" className="mb-3 text-base font-semibold">
                    Actions that failed most
                  </h2>
                  {analyticsSummary.topFailures.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No action failed after its retries in this window.
                    </p>
                  ) : (
                    <ul className="surface divide-y text-sm">
                      {analyticsSummary.topFailures.map((failure) => (
                        <li
                          key={`${failure.actionType}-${failure.eventType}`}
                          className="flex items-baseline justify-between gap-4 px-4 py-3"
                        >
                          <span className="min-w-0 break-words">
                            <code className="font-mono font-medium">{failure.actionType}</code>
                            {' on '}
                            <code className="font-mono">{failure.eventType}</code>
                          </span>
                          <span className="font-semibold tabular-nums">{failure.count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section aria-labelledby="top-events-title" className="min-w-0">
                  <h2 id="top-events-title" className="mb-3 text-base font-semibold">
                    Most frequent events
                  </h2>
                  {analyticsSummary.topEvents.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No workflow events recorded in this window.
                    </p>
                  ) : (
                    <ul className="surface divide-y text-sm">
                      {analyticsSummary.topEvents.map((event) => (
                        <li
                          key={event.eventType}
                          className="flex items-baseline justify-between gap-4 px-4 py-3"
                        >
                          <code className="min-w-0 break-words font-mono">{event.eventType}</code>
                          <span className="font-semibold tabular-nums">{event.count}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </DataStatus>

            <section aria-labelledby="your-tasks-title">
              <h2 id="your-tasks-title" className="mb-3 text-base font-semibold">
                Your tasks
              </h2>
              <DataStatus
                isLoading={tasksLoading}
                isError={tasksFailed}
                resource="your workflow tasks"
                onRetry={() => refetch('workflow-tasks')}
              >
                <StatGroup>
                  <Stat
                    label="Completed"
                    value={`${dashboardMetrics.completionRate}%`}
                    hint={`${dashboardMetrics.completedTasks} of ${dashboardMetrics.totalTasks} tasks`}
                  />
                  <Stat
                    label="Average completion time"
                    value={dashboardMetrics.avgCompletionTime}
                    hint="Per task, all dates"
                  />
                </StatGroup>
              </DataStatus>
            </section>

            <section aria-labelledby="hospital-tasks-title">
              <h2 id="hospital-tasks-title" className="mb-3 text-base font-semibold">
                All tasks in the hospital
              </h2>
              <DataStatus
                isLoading={metricsQuery.isLoading}
                isError={metricsQuery.isError}
                resource="hospital task figures"
                onRetry={() => void metricsQuery.refetch()}
              >
                {!metrics ? (
                  <p className="text-sm text-muted-foreground">No task figures yet.</p>
                ) : (
                  <StatGroup>
                    <Stat label="Total" value={metrics.total_tasks} />
                    <Stat label="Completed" value={metrics.completed_tasks} />
                    <Stat label="Pending" value={metrics.pending_tasks} />
                    <Stat
                      label="Overdue"
                      value={metrics.overdue_tasks}
                      tone={metrics.overdue_tasks > 0 ? 'critical' : 'neutral'}
                    />
                    <Stat
                      label="Average completion time"
                      value={`${Math.round(metrics.average_completion_time)} h`}
                    />
                  </StatGroup>
                )}
              </DataStatus>
            </section>

            {metrics?.role_performance && (
              <section aria-labelledby="roles-title">
                <h2 id="roles-title" className="mb-3 text-base font-semibold">
                  Tasks completed by role
                </h2>
                <ul className="surface divide-y text-sm">
                  {Object.entries(metrics.role_performance).map(([role, performance]) => (
                    <li
                      key={role}
                      className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-4 py-3"
                    >
                      <span className="font-medium">{roleLabel(role)}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {performance.tasks_completed} completed,{' '}
                        {Math.round(performance.average_time / 60)} min on average, satisfaction{' '}
                        {performance.satisfaction_score} of 5
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}

export default WorkflowDashboard;
