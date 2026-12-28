import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { DataStatus } from '@/components/common/DataStatus';
import { MessageSquare } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useToast } from '@/hooks/use-toast';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'task_assignment', label: 'Tasks' },
  { value: 'alert', label: 'Alerts' },
  { value: 'message', label: 'Messages' },
];

export function UnifiedCommunicationHub() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('all');
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [replyingTo, setReplyingTo] = useState<string | null>(null);

  const {
    data: messages = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['unified-messages', profile?.user_id, activeTab],
    queryFn: async () => {
      if (!profile?.user_id) return [];

      let query = supabase
        .from('notifications')
        .select(
          `
          *,
          sender:profiles!notifications_sender_id_fkey(first_name, last_name, role)
        `
        )
        .eq('recipient_id', profile.user_id)
        .order('created_at', { ascending: false })
        .limit(100);

      if (activeTab !== 'all') {
        if (activeTab === 'unread') {
          query = query.eq('read', false);
        } else {
          query = query.eq('type', activeTab);
        }
      }

      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.user_id,
    refetchInterval: 10000,
  });

  const markAsRead = useMutation({
    mutationFn: async (messageId: string) => {
      const { error } = await supabase
        .from('notifications')
        .update({ read: true })
        .eq('id', messageId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['unified-messages'] });
    },
    onError: (error) => {
      toast({
        title: 'Message not marked as read',
        description: error.message,
        variant: 'destructive',
      });
    },
  });

  const sendReply = useMutation({
    mutationFn: async ({ messageId, text }: { messageId: string; text: string }) => {
      const message = messages.find((m) => m.id === messageId);
      if (!message?.sender_id) return;

      const { error } = await supabase.from('notifications').insert({
        recipient_id: message.sender_id,
        sender_id: profile?.id,
        title: `Re: ${message.title}`,
        message: text,
        type: 'message',
        hospital_id: profile?.hospital_id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: 'Reply sent' });
      setReplyText({});
      setReplyingTo(null);
    },
    onError: (error) => {
      toast({ title: 'Reply not sent', description: error.message, variant: 'destructive' });
    },
  });

  const unreadCount = messages.filter((m) => !m.read).length;

  return (
    <section aria-labelledby="hub-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="hub-title" className="text-base font-semibold">
            Messages
          </h2>
          {!isLoading && !isError && (
            <p className="mt-1 text-sm text-muted-foreground">
              {unreadCount === 0 ? 'Nothing unread.' : `${unreadCount} unread.`}
            </p>
          )}
        </div>
        <SegmentedControl
          label="Show messages"
          value={activeTab}
          onValueChange={setActiveTab}
          options={FILTERS}
        />
      </div>

      <DataStatus
        isLoading={isLoading}
        isError={isError}
        resource="messages"
        onRetry={() => void refetch()}
        loadingClassName="h-48"
      >
        {messages.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title={activeTab === 'all' ? 'No messages' : 'No messages match this filter'}
            action={
              activeTab !== 'all' && (
                <Button variant="outline" onClick={() => setActiveTab('all')}>
                  Show all messages
                </Button>
              )
            }
          />
        ) : (
          <ul className="surface divide-y">
            {messages.map((msg: any) => (
              <li key={msg.id} className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-64 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="min-w-0 break-words text-sm font-semibold">{msg.title}</h3>
                      {!msg.read && <Badge>New</Badge>}
                      {(msg.priority === 'urgent' || msg.priority === 'high') && (
                        <Badge variant={msg.priority === 'urgent' ? 'emergency' : 'warning'}>
                          {msg.priority === 'urgent' ? 'Urgent' : 'High'}
                        </Badge>
                      )}
                    </div>
                    <p className="max-w-measure break-words text-sm">{msg.message}</p>
                    <p className="text-xs text-muted-foreground">
                      {msg.sender &&
                        `${msg.sender.first_name} ${msg.sender.last_name} (${msg.sender.role}), `}
                      {formatDistanceToNow(new Date(msg.created_at), { addSuffix: true })}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {msg.sender_id && replyingTo !== msg.id && (
                      <Button size="sm" variant="ghost" onClick={() => setReplyingTo(msg.id)}>
                        Reply
                      </Button>
                    )}
                    {!msg.read && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={markAsRead.isPending && markAsRead.variables === msg.id}
                        onClick={() => markAsRead.mutate(msg.id)}
                      >
                        Mark as read
                      </Button>
                    )}
                  </div>
                </div>

                {replyingTo === msg.id && (
                  <form
                    className="flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (replyText[msg.id]?.trim()) {
                        sendReply.mutate({ messageId: msg.id, text: replyText[msg.id] });
                      }
                    }}
                  >
                    <Input
                      autoFocus
                      aria-label={`Reply to ${msg.title}`}
                      className="min-w-0 flex-1 basis-56"
                      value={replyText[msg.id] || ''}
                      onChange={(e) => setReplyText({ ...replyText, [msg.id]: e.target.value })}
                    />
                    <Button
                      type="submit"
                      loading={sendReply.isPending}
                      disabled={!replyText[msg.id]?.trim()}
                    >
                      Send reply
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => setReplyingTo(null)}>
                      Cancel
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </DataStatus>
    </section>
  );
}
