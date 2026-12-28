import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import type { Tables, TablesUpdate } from '@/integrations/supabase/types';

export type Notification = Tables<'notifications'>;

/** Where a notice leads. Only an address inside the app: colleagues can write this field. */
export const linkOf = (notification: Notification) => {
  const url = notification.action_url;
  return url && /^\/(?![/\\])/.test(url) ? url : null;
};

export const isUrgent = (notification: Notification) =>
  notification.priority === 'urgent' || notification.priority === 'high';

/**
 * The newest notices of the person who is signed in. The bell and the notifications page share it.
 * It asks again every minute, so that a notice still arrives when the live connection is down.
 */
export function useInAppNotifications() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('recipient_id', user!.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return rows as Notification[];
    },
    enabled: !!user?.id,
    refetchInterval: 60_000,
  });
  const notifications = data ?? [];

  /** Marks one notice as read, or all of them when no id is given. */
  const { mutate, isPending } = useMutation({
    mutationFn: async (id: string | undefined) => {
      const change: TablesUpdate<'notifications'> = {
        is_read: true,
        read_at: new Date().toISOString(),
      };
      const update = supabase.from('notifications').update(change).eq('recipient_id', user!.id);
      const { error } = await (id ? update.eq('id', id) : update.eq('is_read', false));
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    onError: () =>
      toast.error('Still marked as new', { description: 'The change was not saved. Try again.' }),
  });

  return {
    notifications,
    unreadCount: notifications.filter((notification) => !notification.is_read).length,
    isLoading,
    /** True only when there is nothing to show: a failed refresh keeps the last list on screen. */
    isError: isError && !data,
    refetch,
    markAsRead: (id: string) => mutate(id),
    markAllAsRead: () => mutate(undefined),
    isMarkingRead: isPending,
  };
}
