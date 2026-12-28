import { useState, useEffect, useRef } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DataError } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton, SkeletonList } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ArrowLeft, MessageSquare, SearchX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { format, parseISO } from 'date-fns';
import { useAuth } from '@/contexts/AuthContext';
import {
  useMessages,
  useConversation,
  useSendMessage,
  useMarkAsRead,
  useMessagesRealtime,
  useMessageContacts,
} from '@/hooks/useSecureMessaging';

export default function DoctorMessagesPage() {
  const { user } = useAuth();
  const [selectedContact, setSelectedContact] = useState<{
    id: string;
    name: string;
    type: string;
  } | null>(null);
  const [newMessage, setNewMessage] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const {
    data: allMessages,
    isLoading: messagesLoading,
    isError: messagesError,
    refetch: refetchMessages,
  } = useMessages();
  const {
    data: conversationMessages,
    isLoading: conversationLoading,
    isError: conversationError,
    refetch: refetchConversation,
  } = useConversation(selectedContact?.id || '');
  useMessageContacts({ includePatients: true, includeStaff: false });
  const sendMessage = useSendMessage();
  const markAsRead = useMarkAsRead();

  useMessagesRealtime();

  // Group messages by contact to show conversations
  const conversations = allMessages?.reduce((acc, msg) => {
    const contactId = msg.sender_id === user?.id ? msg.recipient_id : msg.sender_id;
    const contact = msg.sender_id === user?.id ? msg.recipient : msg.sender;
    const contactName = contact ? `${contact.first_name} ${contact.last_name}` : 'Unknown sender';

    if (!acc.has(contactId)) {
      acc.set(contactId, {
        contactId,
        contactName,
        lastMessage: msg,
        unreadCount: 0,
      });
    }

    const existing = acc.get(contactId)!;
    if (new Date(msg.created_at) > new Date(existing.lastMessage.created_at)) {
      existing.lastMessage = msg;
    }
    if (!msg.is_read && msg.recipient_id === user?.id) {
      existing.unreadCount++;
    }

    return acc;
  }, new Map<string, { contactId: string; contactName: string; lastMessage: any; unreadCount: number }>());

  const conversationsList = conversations ? Array.from(conversations.values()) : [];

  const filteredConversations = conversationsList.filter((conv) =>
    conv.contactName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [conversationMessages]);

  // Mark messages as read when selecting a conversation
  useEffect(() => {
    if (selectedContact && conversationMessages) {
      const unreadIds = conversationMessages
        .filter((m) => !m.is_read && m.recipient_id === user?.id)
        .map((m) => m.id);
      if (unreadIds.length > 0) {
        markAsRead.mutate(unreadIds);
      }
    }
  }, [selectedContact, conversationMessages, user?.id]);

  const handleSendMessage = async () => {
    if (!newMessage.trim() || !selectedContact) return;

    await sendMessage.mutateAsync({
      recipient_id: selectedContact.id,
      content: newMessage,
    });
    setNewMessage('');
  };

  const unreadTotal = conversationsList.reduce((sum, conv) => sum + conv.unreadCount, 0);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Messages"
          description={
            messagesLoading || messagesError
              ? 'Messages from patients'
              : `Messages from patients, ${unreadTotal} unread`
          }
        />

        <div className="grid grid-cols-1 gap-4 lg:h-[max(24rem,calc(100dvh-14rem-var(--dock-height,0px)))] lg:grid-cols-3">
          {/* On a phone, one of the two is on screen at a time. */}
          <section
            aria-label="Conversations"
            className={cn('surface min-w-0 lg:overflow-y-auto', selectedContact && 'max-lg:hidden')}
          >
            {(conversationsList.length > 0 || searchTerm) && (
              <div className="space-y-1.5 border-b p-4">
                <Label htmlFor="conversation-search">Search by patient name</Label>
                <Input
                  id="conversation-search"
                  type="search"
                  autoComplete="off"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            )}
            {messagesError ? (
              <DataError
                resource="your messages"
                onRetry={() => refetchMessages()}
                className="m-4 w-auto"
              />
            ) : messagesLoading ? (
              <div className="p-4">
                <SkeletonList items={5} />
              </div>
            ) : filteredConversations.length > 0 ? (
              <ul className="divide-y">
                {filteredConversations.map((conv) => {
                  const isSelected = selectedContact?.id === conv.contactId;
                  return (
                    <li key={conv.contactId}>
                      <button
                        type="button"
                        aria-current={isSelected || undefined}
                        onClick={() =>
                          setSelectedContact({
                            id: conv.contactId,
                            name: conv.contactName,
                            type: 'patient',
                          })
                        }
                        className={cn(
                          'w-full space-y-0.5 px-4 py-3 text-left transition-colors duration-press hover:bg-muted focus-visible:-outline-offset-2',
                          isSelected && 'bg-primary-subtle'
                        )}
                      >
                        <span className="flex items-baseline justify-between gap-3">
                          <span
                            className={cn(
                              'min-w-0 break-words',
                              conv.unreadCount > 0 ? 'font-semibold' : 'font-medium'
                            )}
                          >
                            {conv.contactName}
                          </span>
                          <time className="shrink-0 text-xs text-muted-foreground">
                            {format(parseISO(conv.lastMessage.created_at), 'd MMM, HH:mm')}
                          </time>
                        </span>
                        <span className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate text-muted-foreground">
                            {conv.lastMessage.content}
                          </span>
                          {conv.unreadCount > 0 && (
                            <span className="shrink-0 font-semibold text-primary">
                              {conv.unreadCount} unread
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : searchTerm ? (
              <EmptyState
                size="sm"
                icon={SearchX}
                title="No conversations match this name"
                action={
                  <Button variant="outline" size="sm" onClick={() => setSearchTerm('')}>
                    Clear search
                  </Button>
                }
              />
            ) : (
              <EmptyState
                size="sm"
                icon={MessageSquare}
                title="No conversations yet"
                description="Messages from your patients appear here."
              />
            )}
          </section>

          <section
            aria-label={
              selectedContact ? `Conversation with ${selectedContact.name}` : 'Conversation'
            }
            className={cn(
              'surface min-w-0 flex-col lg:col-span-2 lg:flex lg:overflow-hidden',
              selectedContact ? 'flex' : 'hidden'
            )}
          >
            {selectedContact ? (
              <>
                <div className="flex items-center gap-2 border-b px-4 py-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="-ml-2 lg:hidden"
                    aria-label="Back to all conversations"
                    onClick={() => setSelectedContact(null)}
                  >
                    <ArrowLeft aria-hidden="true" />
                  </Button>
                  <h2 className="min-w-0 break-words py-1.5 text-base font-semibold">
                    {selectedContact.name}
                  </h2>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  {conversationError ? (
                    <DataError resource="this conversation" onRetry={() => refetchConversation()} />
                  ) : conversationLoading ? (
                    <div role="status" aria-label="Loading this conversation" className="space-y-4">
                      <Skeleton className="h-14 w-3/4" />
                      <Skeleton className="ml-auto h-14 w-3/4" />
                    </div>
                  ) : (
                    <ol className="space-y-4">
                      {conversationMessages?.map((message) => {
                        const isOwnMessage = message.sender_id === user?.id;
                        return (
                          <li
                            key={message.id}
                            className={cn('flex', isOwnMessage && 'justify-end')}
                          >
                            <div
                              className={cn(
                                'max-w-[85%] rounded-xl px-4 py-2 text-sm sm:max-w-[75%]',
                                isOwnMessage ? 'bg-primary-subtle' : 'bg-muted'
                              )}
                            >
                              <p className="text-xs text-muted-foreground">
                                {isOwnMessage ? 'You' : selectedContact.name},{' '}
                                <time>
                                  {format(parseISO(message.created_at), 'd MMM yyyy, HH:mm')}
                                </time>
                              </p>
                              <p className="whitespace-pre-wrap break-words">{message.content}</p>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                  <div ref={messagesEndRef} />
                </div>

                <div className="space-y-1.5 border-t p-4">
                  <Label htmlFor="message-reply">Your message</Label>
                  <Textarea
                    id="message-reply"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    aria-describedby="message-reply-hint"
                    className="min-h-16"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p id="message-reply-hint" className="text-xs text-muted-foreground">
                      Enter sends. Shift and Enter adds a line.
                    </p>
                    <Button
                      onClick={handleSendMessage}
                      disabled={!newMessage.trim()}
                      loading={sendMessage.isPending}
                    >
                      Send
                      <span className="sr-only"> message</span>
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <EmptyState
                icon={MessageSquare}
                title="No conversation open"
                description="Choose a conversation from the list to read and reply."
                className="m-auto"
              />
            )}
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
