import { useState, useEffect } from 'react';
import { DataError } from '@/components/common/DataStatus';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { MessageSquare, Send } from 'lucide-react';
import { useRealtimeUpdates } from '@/hooks/useRealtimeUpdates';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { format } from 'date-fns';

interface Message {
  id: string;
  sender_id: string;
  recipient_id: string | null;
  recipient_role: string | null;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  read: boolean;
  created_at: string;
  sender?: {
    first_name: string;
    last_name: string;
  };
}

export function ReceptionistMessaging() {
  const [open, setOpen] = useState(false);
  // Undefined until the first answer, so an unread or failed inbox is never shown as empty.
  const [messages, setMessages] = useState<Message[]>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [recipientRole, setRecipientRole] = useState<'doctor' | 'nurse'>('doctor');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [loading, setLoading] = useState(false);

  const { profile } = useAuth();
  useRealtimeUpdates();

  const loadMessages = async () => {
    if (!profile?.id) return;

    try {
      const { data, error } = await supabase
        .from('communication_messages')
        .select(
          `
          id,
          sender_id,
          recipient_id,
          recipient_role,
          content,
          priority,
          read,
          created_at,
          sender:profiles!communication_messages_sender_id_fkey(first_name, last_name)
        `
        )
        .or(
          `sender_id.eq.${profile.id},recipient_id.eq.${profile.id},recipient_role.in.(receptionist,doctor,nurse)`
        )
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;
      setLoadFailed(false);
      setMessages(
        (data || []).map((d: any) => ({
          ...d,
          sender: Array.isArray(d.sender) ? d.sender[0] : d.sender,
        }))
      );
    } catch (error) {
      console.error('Error loading messages:', error);
      setLoadFailed(true);
    }
  };

  // Load messages when profile is ready
  useEffect(() => {
    if (profile?.id) {
      loadMessages();
    }
  }, [profile?.id]);

  // Set up realtime subscription directly via Supabase channel
  useEffect(() => {
    if (!profile?.id) return;

    const channel = supabase
      .channel(`messages_${profile.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'communication_messages' },
        (payload) => {
          const newMsg = payload.new as Message;
          setMessages((prev) => [newMsg, ...(prev ?? [])]);
          if (newMsg.priority === 'urgent') {
            toast.error(
              `Urgent message from ${(newMsg as any).sender?.first_name}: ${newMsg.content}`
            );
          } else {
            toast.info(`New message from ${(newMsg as any).sender?.first_name}`);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.id]);

  const sendMessage = async () => {
    if (!newMessage.trim() || !profile?.id) return;

    setLoading(true);
    try {
      // Get hospital_id for the current user
      const { data: userProfile, error: profileError } = await supabase
        .from('profiles')
        .select('hospital_id, first_name, last_name')
        .eq('user_id', profile.id)
        .single();

      if (profileError) throw profileError;

      // Send message to all recipients of the selected role
      await supabase.from('communication_messages').insert({
        hospital_id: userProfile.hospital_id,
        sender_id: profile.id,
        sender_role: 'receptionist',
        sender_name: `${userProfile.first_name} ${userProfile.last_name}`,
        recipient_role: recipientRole,
        message_type: priority === 'urgent' ? 'urgent_alert' : 'general',
        subject: `Message from Receptionist`,
        content: newMessage.trim(),
        priority,
        read: false,
      });

      toast.success(`Message sent to all ${recipientRole}s`);
      setNewMessage('');
      setPriority('medium');
      loadMessages(); // Refresh messages
    } catch (error) {
      toast.error('Message not sent');
    } finally {
      setLoading(false);
    }
  };

  const markAsRead = async (messageId: string) => {
    try {
      const { error } = await supabase
        .from('communication_messages')
        .update({ read: true, read_at: new Date().toISOString() })
        .eq('id', messageId);
      if (error) throw error;
      setMessages((prev) => prev?.map((m) => (m.id === messageId ? { ...m, read: true } : m)));
    } catch (error) {
      console.error('Error marking message as read:', error);
    }
  };

  const isUnread = (message: Message) =>
    !message.read &&
    (message.recipient_id === profile?.id || message.recipient_role === 'receptionist');
  const unreadCount = (messages ?? []).filter(isUnread).length;

  const renderMessages = () => {
    if (loadFailed) return <DataError resource="messages" onRetry={() => void loadMessages()} />;
    if (!messages)
      return (
        <div role="status" aria-label="Loading messages" className="space-y-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      );
    if (messages.length === 0)
      return (
        <EmptyState
          icon={MessageSquare}
          size="sm"
          title="No messages yet"
          description="Messages to and from doctors and nurses appear here."
        />
      );
    return (
      <ul className="max-h-96 divide-y overflow-y-auto rounded-xl border">
        {messages.map((message) => {
          const sender = `${message.sender?.first_name ?? ''} ${message.sender?.last_name ?? ''}`;
          return (
            <li
              key={message.id}
              className={cn('space-y-1 px-4 py-3 text-sm', isUnread(message) && 'bg-info-subtle')}
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="min-w-0 break-words font-medium">
                  {sender.trim() || 'Unknown sender'}
                </span>
                {message.priority === 'urgent' && <Badge variant="destructive">Urgent</Badge>}
                {message.priority === 'high' && <Badge variant="warning">High priority</Badge>}
                <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                  {format(new Date(message.created_at), 'd MMM, HH:mm')}
                </span>
              </div>
              <p className="whitespace-pre-line break-words">{message.content}</p>
              {isUnread(message) && (
                <Button size="sm" variant="outline" onClick={() => markAsRead(message.id)}>
                  Mark as read<span className="sr-only">, message from {sender}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <>
      <Button variant="outline" className="w-full justify-start" onClick={() => setOpen(true)}>
        <MessageSquare />
        Messages
        {unreadCount > 0 && (
          <Badge variant="info" className="ml-auto">
            {unreadCount} unread
          </Badge>
        )}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Messages</DialogTitle>
            <DialogDescription>Between the front desk and the clinical teams.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-6 md:grid-cols-2">
            <section aria-labelledby="recent-messages" className="min-w-0 space-y-3">
              <h3 id="recent-messages" className="text-sm font-medium">
                Recent
              </h3>
              {renderMessages()}
            </section>

            <form
              className="min-w-0 space-y-4"
              aria-labelledby="new-message"
              onSubmit={(event) => {
                event.preventDefault();
                void sendMessage();
              }}
            >
              <h3 id="new-message" className="text-sm font-medium">
                New message
              </h3>
              <div className="space-y-2">
                <Label htmlFor="recipient">Send to</Label>
                <Select value={recipientRole} onValueChange={(v: any) => setRecipientRole(v)}>
                  <SelectTrigger id="recipient">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="doctor">All doctors</SelectItem>
                    <SelectItem value="nurse">All nurses</SelectItem>
                    <SelectItem value="pharmacist">Pharmacy team</SelectItem>
                    <SelectItem value="lab_technician">Laboratory team</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="priority">Priority</Label>
                <Select value={priority} onValueChange={(v: any) => setPriority(v)}>
                  <SelectTrigger id="priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low, for information</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent or emergency</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="message-body">Message</Label>
                <Textarea
                  id="message-body"
                  rows={5}
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  required
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                loading={loading}
                disabled={!newMessage.trim() || loading}
              >
                <Send />
                Send message
              </Button>
            </form>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
