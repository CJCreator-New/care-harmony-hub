import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Calendar,
  FlaskConical,
  OctagonAlert,
  Pill,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';

export interface Notification {
  id: string;
  recipient_id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  metadata?: any;
  created_at: string;
}

const TYPE_ICON: Record<string, LucideIcon> = {
  emergency: OctagonAlert,
  consultation: Stethoscope,
  lab_results: FlaskConical,
  prescription_ready: Pill,
  appointment_reminder: Calendar,
};

export function NotificationsSystem() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const {
    data: notifications = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('recipient_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20);

      if (error) {
        console.error('Error fetching notifications:', error);
        throw error;
      }
      return data as Notification[];
    },
    enabled: !!user,
  });

  const markAsReadMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllAsReadMutation = useMutation({
    mutationFn: async () => {
      if (!user) return;
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('recipient_id', user.id)
        .eq('is_read', false);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('All notifications marked as read');
    },
  });

  // Derive unreadCount directly from notifications to ensure immediate render on data load
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel(`notifications-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          const newNotification = payload.new as Notification;
          queryClient.invalidateQueries({ queryKey: ['notifications'] });

          if (newNotification.priority === 'urgent' || newNotification.priority === 'high') {
            toast.error(newNotification.title, {
              description: newNotification.message,
              duration: 10000,
            });
          } else {
            toast.info(newNotification.title, {
              description: newNotification.message,
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, queryClient]);

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      const isAltT = e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 't';
      const isF8 = e.key === 'F8';
      if (!isAltT && !isF8) return;

      e.preventDefault();
      setOpen((prev) => !prev);
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''} (Alt+T, F8)`}
        >
          <Bell />
          {unreadCount > 0 && (
            <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold leading-none text-primary-foreground ring-2 ring-background">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="flex max-h-[min(34rem,80dvh)] w-[min(24rem,calc(100vw-1.5rem))] flex-col p-0"
      >
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b px-4">
          <h2 className="text-sm font-semibold">Notifications</h2>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => markAllAsReadMutation.mutate()}
              loading={markAllAsReadMutation.isPending}
              className="-mr-2"
            >
              Mark all read
            </Button>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {isLoading ? (
            <div className="space-y-4 p-4" role="status" aria-label="Loading notifications">
              {[0, 1, 2].map((row) => (
                <div key={row} className="space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-full" />
                </div>
              ))}
            </div>
          ) : isError ? (
            <div className="space-y-3 p-6 text-center text-sm">
              <p className="font-medium">Notifications did not load</p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>
                Try again
              </Button>
            </div>
          ) : notifications.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm">
              <p className="font-medium">You are up to date</p>
              <p className="mt-1 text-muted-foreground">
                Updates about your patients and schedule appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y">
              {notifications.map((notification) => {
                const Icon = TYPE_ICON[notification.type] ?? Bell;
                const body = (
                  <>
                    <Icon
                      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-3">
                        <span
                          className={cn('line-clamp-2', !notification.is_read && 'font-semibold')}
                        >
                          {notification.title}
                        </span>
                        {(notification.priority === 'urgent' ||
                          notification.priority === 'high') && (
                          <Badge
                            variant={notification.priority === 'urgent' ? 'emergency' : 'urgent'}
                            className="shrink-0"
                          >
                            {notification.priority === 'urgent' ? 'Urgent' : 'High'}
                          </Badge>
                        )}
                      </span>
                      <span className="mt-0.5 line-clamp-2 text-muted-foreground">
                        {notification.message}
                      </span>
                      <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                        {formatDistanceToNow(new Date(notification.created_at), {
                          addSuffix: true,
                        })}
                        {!notification.is_read && (
                          <span className="font-medium text-primary">New</span>
                        )}
                      </span>
                    </span>
                  </>
                );
                // A11Y-08: an unread notification is a button that marks it read. Read items do nothing, so they expose no control.
                return (
                  <li key={notification.id} className="text-sm">
                    {notification.is_read ? (
                      <div className="flex gap-3 px-4 py-3">{body}</div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => markAsReadMutation.mutate(notification.id)}
                        className="flex w-full gap-3 bg-primary-subtle px-4 py-3 text-left transition-colors duration-press hover:bg-accent focus-visible:-outline-offset-2"
                      >
                        {body}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="shrink-0 border-t p-1">
          <Button
            variant="ghost"
            className="w-full"
            onClick={() => {
              setOpen(false);
              navigate('/notifications');
            }}
          >
            See all notifications
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
