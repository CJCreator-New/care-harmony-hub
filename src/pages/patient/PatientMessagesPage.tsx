import { useState, useEffect, useRef } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DataError } from '@/components/common/DataStatus';
import { ArrowLeft, MessageSquare, Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  useMessages,
  useConversation,
  useSendMessage,
  useMarkAsRead,
  useMessagesRealtime,
  useMessageContacts,
  Message,
} from '@/hooks/useSecureMessaging';
import { getRoleLabel, type UserRole } from '@/types/rbac';
import { format, parseISO } from 'date-fns';
import { cn } from '@/lib/utils';

export default function PatientMessagesPage() {
  const { user } = useAuth();
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [newMessage, setNewMessage] = useState('');
  const [isNewMessageDialogOpen, setIsNewMessageDialogOpen] = useState(false);
  const [newConvoRecipient, setNewConvoRecipient] = useState('');
  const [newConvoSubject, setNewConvoSubject] = useState('');
  const [newConvoMessage, setNewConvoMessage] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const {
    data: allMessages = [],
    isLoading: messagesLoading,
    isError: messagesError,
    refetch: refetchMessages,
  } = useMessages();
  const {
    data: conversation = [],
    isLoading: conversationLoading,
    isError: conversationError,
    refetch: refetchConversation,
  } = useConversation(selectedContactId);
  const {
    data: contacts = [],
    isLoading: contactsLoading,
    isError: contactsError,
    refetch: refetchContacts,
  } = useMessageContacts();
  const sendMessage = useSendMessage();
  const markAsRead = useMarkAsRead();

  // Enable realtime updates
  useMessagesRealtime();

  // Get unique conversations (group by other user)
  const conversations = allMessages.reduce((acc, msg) => {
    const otherId = msg.sender_id === user?.id ? msg.recipient_id : msg.sender_id;
    const otherName = msg.sender_id === user?.id ? msg.recipient : msg.sender;

    if (!acc.has(otherId)) {
      acc.set(otherId, {
        contactId: otherId,
        contactName: otherName ? `${otherName.first_name} ${otherName.last_name}` : 'The hospital',
        lastMessage: msg,
        unreadCount: 0,
      });
    }

    // Count unread
    if (msg.recipient_id === user?.id && !msg.is_read) {
      const existing = acc.get(otherId);
      if (existing) {
        existing.unreadCount++;
      }
    }

    return acc;
  }, new Map<string, { contactId: string; contactName: string; lastMessage: Message; unreadCount: number }>());

  // Auto scroll to bottom when conversation changes
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [conversation]);

  // Mark messages as read when viewing conversation
  useEffect(() => {
    if (selectedContactId && conversation.length > 0) {
      const unreadIds = conversation
        .filter((m) => m.recipient_id === user?.id && !m.is_read)
        .map((m) => m.id);

      if (unreadIds.length > 0) {
        markAsRead.mutate(unreadIds);
      }
    }
  }, [selectedContactId, conversation, user?.id]);

  const handleSendMessage = async () => {
    if (!newMessage.trim() || !selectedContactId) return;

    try {
      await sendMessage.mutateAsync({
        recipient_id: selectedContactId,
        content: newMessage.trim(),
      });
    } catch {
      return; // The hook says that it was not sent. The text stays in the box.
    }
    setNewMessage('');
  };

  const handleStartNewConversation = async () => {
    if (!newConvoRecipient || !newConvoMessage.trim()) return;

    try {
      await sendMessage.mutateAsync({
        recipient_id: newConvoRecipient,
        subject: newConvoSubject || undefined,
        content: newConvoMessage.trim(),
      });
    } catch {
      return; // The hook says that it was not sent. The dialog stays open with the text.
    }

    setIsNewMessageDialogOpen(false);
    setNewConvoRecipient('');
    setNewConvoSubject('');
    setNewConvoMessage('');
    setSelectedContactId(newConvoRecipient);
  };

  const conversationsList = Array.from(conversations.values());
  const unreadTotal = conversationsList.reduce((sum, convo) => sum + convo.unreadCount, 0);
  const contactOptions = contacts.map((contact) => ({
    value: contact.user_id,
    label: `${contact.first_name} ${contact.last_name}, ${getRoleLabel(contact.role as UserRole).toLowerCase()}`,
  }));
  const nameOf = (userId: string) => {
    const contact = contacts.find((person) => person.user_id === userId);
    return contact && `${contact.first_name} ${contact.last_name}`;
  };
  const selectedName = selectedContactId
    ? (conversations.get(selectedContactId)?.contactName ??
      nameOf(selectedContactId) ??
      'Conversation')
    : null;

  return (
    <DashboardLayout>
      <div className="space-y-6 text-base">
        <PageHeader
          title="Messages"
          description={
            messagesError ? undefined : unreadTotal > 0 ? `${unreadTotal} new` : 'No new messages'
          }
          descriptionPending={messagesLoading}
          actions={
            <Button onClick={() => setIsNewMessageDialogOpen(true)}>
              <Plus aria-hidden="true" />
              New message
            </Button>
          }
        />

        <div className="grid grid-cols-1 gap-4 lg:h-[max(24rem,calc(100dvh-16rem))] lg:grid-cols-3">
          {/* On a phone, one of the two is on screen at a time. */}
          <section
            aria-label="Conversations"
            className={cn(
              'surface min-w-0 lg:overflow-y-auto',
              selectedContactId && 'hidden lg:block'
            )}
          >
            {messagesError ? (
              <div className="p-4">
                <DataError resource="your messages" onRetry={() => void refetchMessages()} />
              </div>
            ) : messagesLoading ? (
              <div className="divide-y" role="status" aria-label="Loading your messages">
                {['a', 'b', 'c'].map((key) => (
                  <div key={key} className="space-y-2 p-4">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-4 w-full" />
                  </div>
                ))}
              </div>
            ) : conversationsList.length === 0 ? (
              <EmptyState
                icon={MessageSquare}
                title="No conversations yet"
                description="Ask your care team a question. Their reply will appear here."
                action={
                  <Button variant="outline" onClick={() => setIsNewMessageDialogOpen(true)}>
                    Write a message
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y">
                {conversationsList.map((convo) => (
                  <li key={convo.contactId}>
                    <button
                      type="button"
                      aria-current={selectedContactId === convo.contactId || undefined}
                      className={cn(
                        'w-full px-4 py-3 text-left transition-colors duration-press hover:bg-muted focus-visible:-outline-offset-2',
                        selectedContactId === convo.contactId && 'bg-primary-subtle'
                      )}
                      onClick={() => setSelectedContactId(convo.contactId)}
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span
                          className={cn(
                            'min-w-0 truncate',
                            convo.unreadCount > 0 ? 'font-semibold' : 'font-medium'
                          )}
                        >
                          {convo.contactName}
                        </span>
                        <time className="shrink-0 text-xs text-muted-foreground">
                          {format(parseISO(convo.lastMessage.created_at), 'd MMM, HH:mm')}
                        </time>
                      </span>
                      <span className="mt-0.5 flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-sm text-muted-foreground">
                          {convo.lastMessage.content}
                        </span>
                        {convo.unreadCount > 0 && (
                          <span className="shrink-0 text-sm font-semibold text-primary">
                            {convo.unreadCount} new
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-label={selectedName ? `Conversation with ${selectedName}` : 'Conversation'}
            className={cn(
              'surface min-w-0 flex-col lg:col-span-2 lg:flex lg:overflow-hidden',
              selectedContactId ? 'flex' : 'hidden'
            )}
          >
            {selectedContactId ? (
              <>
                <div className="flex items-center gap-2 border-b px-4 py-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="-ml-2 lg:hidden"
                    aria-label="Back to all conversations"
                    onClick={() => setSelectedContactId(null)}
                  >
                    <ArrowLeft aria-hidden="true" />
                  </Button>
                  <h2 className="min-w-0 truncate py-1.5 text-base font-semibold">
                    {selectedName}
                  </h2>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  {conversationError ? (
                    <DataError
                      resource="this conversation"
                      onRetry={() => void refetchConversation()}
                    />
                  ) : conversationLoading ? (
                    <div className="space-y-4" role="status" aria-label="Loading this conversation">
                      <Skeleton className="h-16 w-3/4" />
                      <Skeleton className="ml-auto h-16 w-3/4" />
                    </div>
                  ) : (
                    <ol className="space-y-4">
                      {conversation.map((msg) => {
                        const isOwn = msg.sender_id === user?.id;
                        return (
                          <li key={msg.id} className={cn('flex', isOwn && 'justify-end')}>
                            <div
                              className={cn(
                                'max-w-[85%] rounded-xl px-4 py-2 sm:max-w-[75%]',
                                isOwn ? 'bg-primary-subtle' : 'bg-muted'
                              )}
                            >
                              <p className="text-xs text-muted-foreground">
                                {isOwn ? 'You' : selectedName},{' '}
                                <time>{format(parseISO(msg.created_at), 'd MMM yyyy, HH:mm')}</time>
                              </p>
                              {msg.subject && <p className="font-semibold">{msg.subject}</p>}
                              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                <div className="space-y-2 border-t p-4">
                  <Label htmlFor="reply">Your reply</Label>
                  <Textarea
                    id="reply"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    className="min-h-20 text-base"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                  />
                  <div className="flex justify-end">
                    <Button
                      onClick={handleSendMessage}
                      disabled={!newMessage.trim()}
                      loading={sendMessage.isPending}
                    >
                      Send
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <EmptyState
                icon={MessageSquare}
                title="Choose a conversation"
                description="Pick one from the list, or write a new message."
                className="m-auto"
              />
            )}
          </section>
        </div>

        <Dialog open={isNewMessageDialogOpen} onOpenChange={setIsNewMessageDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New message</DialogTitle>
              <DialogDescription>
                Write to someone in your care team. In an emergency call 112 or 108.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="new-message-to">To (required)</Label>
                <Combobox
                  id="new-message-to"
                  options={contactOptions}
                  value={newConvoRecipient}
                  onValueChange={setNewConvoRecipient}
                  placeholder={contactsLoading ? 'Loading names' : 'Choose a person'}
                  searchPlaceholder="Type a name"
                  emptyMessage="No one by that name."
                  disabled={contactsLoading || contactsError}
                  aria-busy={contactsLoading}
                  aria-required
                />
                {contactsError && (
                  <DataError resource="the list of people" onRetry={() => void refetchContacts()} />
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="new-message-subject">Subject</Label>
                <Input
                  id="new-message-subject"
                  value={newConvoSubject}
                  onChange={(e) => setNewConvoSubject(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="new-message-body">Message (required)</Label>
                <Textarea
                  id="new-message-body"
                  value={newConvoMessage}
                  onChange={(e) => setNewConvoMessage(e.target.value)}
                  className="min-h-32"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setIsNewMessageDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={handleStartNewConversation}
                disabled={!newConvoRecipient || !newConvoMessage.trim()}
                loading={sendMessage.isPending}
              >
                Send message
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
