import { useState } from 'react';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { format, formatDistanceToNow } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DataError } from '@/components/common/DataStatus';
import { useInAppNotifications, Notification } from '@/hooks/useInAppNotifications';
import { useAuth } from '@/contexts/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertTriangle,
  Bell,
  Calendar,
  ChevronRight,
  ClipboardList,
  CreditCard,
  FlaskConical,
  MessageSquare,
  OctagonAlert,
  Pill,
  Search,
  Settings,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/** The database holds more types than the hook's union names, so a lookup can miss. */
const TYPE: Record<string, { icon: LucideIcon; label: string }> = {
  appointment_reminder: { icon: Calendar, label: 'Appointment' },
  prescription_ready: { icon: Pill, label: 'Prescription' },
  lab_results: { icon: FlaskConical, label: 'Lab results' },
  invoice: { icon: CreditCard, label: 'Billing' },
  system: { icon: Settings, label: 'System' },
  message: { icon: MessageSquare, label: 'Message' },
  alert: { icon: AlertTriangle, label: 'Alert' },
  task: { icon: ClipboardList, label: 'Task' },
  emergency: { icon: OctagonAlert, label: 'Emergency' },
  consultation: { icon: Stethoscope, label: 'Consultation' },
};
const OTHER_TYPE = { icon: Bell, label: null };

type Filter = 'all' | 'unread' | 'urgent';

const isUrgent = (notification: Notification) =>
  notification.priority === 'urgent' || notification.priority === 'high';

function NotificationBody({ notification }: { notification: Notification }) {
  const { icon: Icon, label } = TYPE[notification.type] ?? OTHER_TYPE;
  const createdAt = new Date(notification.created_at);

  return (
    <>
      <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <span className={cn('min-w-0 break-words', !notification.is_read && 'font-semibold')}>
            {notification.title}
          </span>
          {isUrgent(notification) && (
            <Badge variant={notification.priority === 'urgent' ? 'emergency' : 'urgent'}>
              {notification.priority === 'urgent' ? 'Urgent' : 'High'}
            </Badge>
          )}
        </span>
        <span className="mt-0.5 block whitespace-pre-line break-words text-sm text-muted-foreground">
          {notification.message}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {!notification.is_read && <span className="font-semibold text-primary">New</span>}
          {label && <span>{label}</span>}
          <time dateTime={notification.created_at} className="tabular-nums">
            {format(createdAt, 'd MMM yyyy, HH:mm')} (
            {formatDistanceToNow(createdAt, { addSuffix: true })})
          </time>
        </span>
      </span>
    </>
  );
}

export default function NotificationsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const {
    notifications,
    unreadCount,
    isLoading,
    refetch,
    markAsRead,
    markAllAsRead,
    isMarkingRead,
  } = useInAppNotifications();

  // The hook does not pass its error on, so it is read from the same query. Without this a failed
  // read looks like an empty list.
  const queryKey = ['notifications', user?.id];
  const isFetching = useIsFetching({ queryKey, exact: true }) > 0;
  const isError = !isFetching && queryClient.getQueryState(queryKey)?.status === 'error';

  const search = searchQuery.trim().toLowerCase();
  const visible = notifications.filter(
    (notification) =>
      (filter === 'all' ||
        (filter === 'unread' ? !notification.is_read : isUrgent(notification))) &&
      (notification.title.toLowerCase().includes(search) ||
        notification.message.toLowerCase().includes(search))
  );

  const handleNotificationClick = (notification: Notification) => {
    if (!notification.is_read) markAsRead(notification.id);
    if (notification.action_url) navigate(notification.action_url);
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Notifications"
          description={
            isLoading || isError
              ? undefined
              : unreadCount > 0
                ? `${unreadCount} unread`
                : 'You are up to date'
          }
          actions={
            unreadCount > 0 && (
              <Button variant="outline" onClick={() => markAllAsRead()} loading={isMarkingRead}>
                Mark all as read
              </Button>
            )
          }
        />

        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            label="Show"
            value={filter}
            onValueChange={(value) => setFilter(value as Filter)}
            options={[
              { value: 'all', label: 'All' },
              { value: 'unread', label: 'Unread', count: unreadCount || undefined },
              {
                value: 'urgent',
                label: 'Urgent',
                count: notifications.filter(isUrgent).length || undefined,
              },
            ]}
          />
          <div className="relative min-w-0 flex-1 basis-56">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Search notifications"
              placeholder="Search notifications"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        {isError ? (
          <DataError resource="your notifications" onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="surface divide-y" role="status" aria-label="Loading notifications">
            {['a', 'b', 'c', 'd', 'e'].map((key) => (
              <div key={key} className="space-y-2 p-4">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-2/3" />
                <Skeleton className="h-3 w-1/4" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="surface">
            {notifications.length === 0 ? (
              <EmptyState
                icon={Bell}
                title="No notifications"
                description="Updates about your patients and schedule appear here."
              />
            ) : (
              <EmptyState
                icon={Bell}
                title="No notifications match"
                action={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearchQuery('');
                      setFilter('all');
                    }}
                  >
                    Show all notifications
                  </Button>
                }
              />
            )}
          </div>
        ) : (
          <ul className="surface divide-y overflow-hidden">
            {visible.map((notification) => (
              <li key={notification.id}>
                {/* A read notification without a link has nothing to do, so it is not a button. */}
                {notification.is_read && !notification.action_url ? (
                  <div className="flex gap-3 p-4">
                    <NotificationBody notification={notification} />
                  </div>
                ) : (
                  <button
                    type="button"
                    className="flex w-full gap-3 p-4 text-left transition-colors duration-press hover:bg-muted focus-visible:-outline-offset-2"
                    onClick={() => handleNotificationClick(notification)}
                  >
                    <NotificationBody notification={notification} />
                    <span className="sr-only">
                      {notification.action_url ? 'Open details' : 'Mark as read'}
                    </span>
                    {notification.action_url && (
                      <ChevronRight
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </DashboardLayout>
  );
}
