import { useEffect, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { ArrowLeft, MessageSquare } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton, SkeletonList } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import {
  useConversation,
  useMarkAsRead,
  useMessageContacts,
  useMessages,
  useMessagesRealtime,
  useSendMessage,
  type Message,
  type MessageContact,
} from '@/hooks/useSecureMessaging';
import { cn } from '@/lib/utils';
import { ROLE_INFO, type UserRole } from '@/types/rbac';

const NO_NAME = 'Name not available';

const roleLabel = (role: string) => ROLE_INFO[role as UserRole]?.label ?? role;

const describe = (contact: MessageContact) =>
  [roleLabel(contact.role), contact.mrn].filter(Boolean).join(', ');

interface Conversation {
  otherId: string;
  name: string;
  last: Message;
  unread: number;
}

/** One entry per person, newest first, because the messages come newest first. */
function conversationsOf(messages: Message[], me: string | undefined): Conversation[] {
  const byPerson = new Map<string, Conversation>();
  for (const message of messages) {
    const isMine = message.sender_id === me;
    const otherId = isMine ? message.recipient_id : message.sender_id;
    const other = isMine ? message.recipient : message.sender;
    const entry = byPerson.get(otherId) ?? {
      otherId,
      name: other ? fullName(other) : NO_NAME,
      last: message,
      unread: 0,
    };
    if (!isMine && !message.is_read) entry.unread += 1;
    byPerson.set(otherId, entry);
  }
  return [...byPerson.values()];
}

/** Messages with colleagues and patients: the one place where staff write to each other. */
export default function DoctorMessagesPage() {
  const { user } = useAuth();
  const [otherId, setOtherId] = useState<string | null>(null);
  const messages = useMessages();
  const contacts = useMessageContacts();
  useMessagesRealtime();

  const conversations = conversationsOf(messages.data ?? [], user?.id);
  const unread = conversations.reduce((sum, conversation) => sum + conversation.unread, 0);
  const contact = contacts.data?.find((person) => person.user_id === otherId);
  const name = contact
    ? fullName(contact)
    : (conversations.find((conversation) => conversation.otherId === otherId)?.name ?? NO_NAME);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Messages"
          description={
            messages.data ? (unread > 0 ? `${unread} unread` : 'Nothing unread') : undefined
          }
          descriptionPending={messages.isLoading}
        />

        <div className="grid grid-cols-1 gap-4 lg:h-[max(24rem,calc(100dvh-14rem-var(--dock-height,0px)))] lg:grid-cols-3">
          {/* On a phone, one of the two is on screen at a time. */}
          <section
            aria-label="Conversations"
            className={cn('surface min-w-0 lg:overflow-y-auto', otherId && 'max-lg:hidden')}
          >
            <div className="space-y-2 border-b p-4">
              <Label htmlFor="write-to">Write to</Label>
              {contacts.isError ? (
                <DataError resource="the list of people" onRetry={() => void contacts.refetch()} />
              ) : (
                <Combobox
                  id="write-to"
                  className="w-full"
                  value=""
                  onValueChange={setOtherId}
                  placeholder={contacts.isLoading ? 'Loading names' : 'A colleague or a patient'}
                  searchPlaceholder="Name, role or MRN"
                  emptyMessage="Nobody matches. Patients appear here once they use the patient portal."
                  disabled={contacts.isLoading}
                  aria-busy={contacts.isLoading}
                  options={(contacts.data ?? []).map((person) => ({
                    value: person.user_id,
                    label: fullName(person),
                    detail: describe(person),
                  }))}
                />
              )}
            </div>
            {messages.isError ? (
              <DataError
                resource="your messages"
                onRetry={() => void messages.refetch()}
                className="m-4 w-auto"
              />
            ) : messages.isLoading ? (
              <div className="p-4">
                <SkeletonList items={5} />
              </div>
            ) : conversations.length === 0 ? (
              <EmptyState
                size="sm"
                icon={MessageSquare}
                title="No conversations yet"
                description="Choose a person above to write the first message."
              />
            ) : (
              <ul className="divide-y">
                {conversations.map((conversation) => (
                  <li key={conversation.otherId}>
                    <button
                      type="button"
                      aria-current={conversation.otherId === otherId || undefined}
                      onClick={() => setOtherId(conversation.otherId)}
                      className={cn(
                        'w-full space-y-0.5 px-4 py-3 text-left transition-colors duration-press hover:bg-muted focus-visible:-outline-offset-2',
                        conversation.otherId === otherId && 'bg-primary-subtle'
                      )}
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span
                          className={cn(
                            'min-w-0 break-words',
                            conversation.unread > 0 ? 'font-semibold' : 'font-medium'
                          )}
                        >
                          {conversation.name}
                        </span>
                        <time className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {format(parseISO(conversation.last.created_at), 'd MMM, HH:mm')}
                        </time>
                      </span>
                      <span className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate text-muted-foreground">
                          {conversation.last.content}
                        </span>
                        {conversation.unread > 0 && (
                          <span className="shrink-0 font-semibold text-primary">
                            {conversation.unread} unread
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {otherId ? (
            // A new person is a new panel, so text typed for one person cannot go to another.
            <Thread
              key={otherId}
              otherId={otherId}
              name={name}
              detail={contact && describe(contact)}
              isPatient={contact?.role === 'patient'}
              onBack={() => setOtherId(null)}
            />
          ) : (
            <section
              aria-label="Conversation"
              className="surface hidden min-w-0 flex-col lg:col-span-2 lg:flex"
            >
              <EmptyState
                icon={MessageSquare}
                title="No conversation open"
                description="Choose a conversation from the list to read and reply."
                className="m-auto"
              />
            </section>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

interface ThreadProps {
  otherId: string;
  name: string;
  detail?: string;
  isPatient: boolean;
  onBack: () => void;
}

/** What was typed and not sent, by writer and reader, for as long as the app is open. */
const drafts = new Map<string, string>();

function Thread({ otherId, name, detail, isPatient, onBack }: ThreadProps) {
  const { user } = useAuth();
  const { data: messages, isLoading, isError, refetch } = useConversation(otherId);
  const { mutateAsync: send, isPending, isError: wasNotSent } = useSendMessage();
  const { mutate: markAsRead } = useMarkAsRead();
  // The writer is part of the key: ward computers are shared.
  const draftKey = `${user?.id}:${otherId}`;
  const [text, setText] = useState(() => drafts.get(draftKey) ?? '');
  const endRef = useRef<HTMLDivElement>(null);
  const change = (next: string) => {
    drafts.set(draftKey, next);
    setText(next);
  };

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    const unread = messages?.filter((m) => !m.is_read && m.recipient_id === user?.id);
    if (unread?.length) markAsRead(unread.map((m) => m.id));
  }, [messages, user?.id, markAsRead]);

  const submit = async () => {
    const content = text.trim();
    if (!content || isPending) return;
    try {
      await send({ recipient_id: otherId, content, isPatient });
      change('');
    } catch {
      // Shown below, and the text stays in the box.
    }
  };

  return (
    <section
      aria-label={`Conversation with ${name}`}
      className="surface flex min-w-0 flex-col lg:col-span-2 lg:overflow-hidden"
    >
      <div className="flex items-center gap-2 border-b px-4 py-2">
        <Button
          variant="ghost"
          size="icon"
          className="-ml-2 lg:hidden"
          aria-label="Back to all conversations"
          onClick={onBack}
        >
          <ArrowLeft aria-hidden="true" />
        </Button>
        <div className="min-w-0 py-1.5">
          <h2 className="break-words text-base font-semibold">{name}</h2>
          {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {isError && !messages ? (
          <DataError resource="this conversation" onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div role="status" aria-label="Loading this conversation" className="space-y-4">
            <Skeleton className="h-14 w-3/4" />
            <Skeleton className="ml-auto h-14 w-3/4" />
          </div>
        ) : !messages?.length ? (
          <p className="text-sm text-muted-foreground">No messages with {name} yet.</p>
        ) : (
          <ol className="space-y-4">
            {messages.map((message) => {
              const isMine = message.sender_id === user?.id;
              return (
                <li key={message.id} className={cn('flex', isMine && 'justify-end')}>
                  <div
                    className={cn(
                      'max-w-[85%] rounded-xl px-4 py-2 text-sm sm:max-w-[75%]',
                      isMine ? 'bg-primary-subtle' : 'bg-muted'
                    )}
                  >
                    <p className="text-xs text-muted-foreground">
                      {isMine ? 'You' : name},{' '}
                      <time dateTime={message.created_at} className="tabular-nums">
                        {format(parseISO(message.created_at), 'd MMM yyyy, HH:mm')}
                      </time>
                      {isMine && message.is_read && ', read'}
                    </p>
                    <p className="whitespace-pre-wrap break-words">{message.content}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <div ref={endRef} />
      </div>

      <div className="space-y-2 border-t p-4">
        <Label htmlFor="message-reply">Your message</Label>
        <Textarea
          id="message-reply"
          value={text}
          onChange={(event) => change(event.target.value)}
          aria-describedby="message-reply-hint"
          className="min-h-16"
          onKeyDown={(event) => {
            // While an Indian-language keyboard is composing a word, Enter finishes the word.
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void submit();
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            id="message-reply-hint"
            className={cn('text-sm', wasNotSent ? 'text-destructive' : 'text-muted-foreground')}
          >
            {wasNotSent
              ? 'Not sent. Your message is still here, try again.'
              : 'Enter sends. Shift and Enter adds a line.'}
          </p>
          <Button onClick={() => void submit()} disabled={!text.trim()} loading={isPending}>
            Send
          </Button>
        </div>
      </div>
    </section>
  );
}
