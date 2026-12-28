import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useEffect } from 'react';
import { sanitizeLogMessage } from '@/utils/sanitize';
import { getDevTestRole } from '@/utils/devRoleSwitch';
import type { TablesInsert } from '@/integrations/supabase/types';

export interface Message {
  id: string;
  hospital_id: string;
  sender_id: string;
  recipient_id: string;
  patient_id: string | null;
  subject: string | null;
  content: string;
  is_read: boolean;
  read_at: string | null;
  parent_message_id: string | null;
  created_at: string;
  sender?: {
    first_name: string;
    last_name: string;
  };
  recipient?: {
    first_name: string;
    last_name: string;
  };
}

export interface SendMessageParams {
  recipient_id: string;
  subject?: string;
  content: string;
  parent_message_id?: string;
  /** Sends a patient's notice to the patient's own messages page. */
  isPatient?: boolean;
}

type Name = { first_name: string; last_name: string };

/**
 * Names by sign-in id. Staff are in `profiles`; a patient's name is on their patient record. A name
 * that cannot be read must not hide the message, so this never fails: the page shows what is missing.
 */
async function namesOf(userIds: string[]): Promise<Map<string, Name>> {
  const [staff, patients] = await Promise.all([
    supabase.from('profiles').select('user_id, first_name, last_name').in('user_id', userIds),
    supabase.from('patients').select('user_id, first_name, last_name').in('user_id', userIds),
  ]);
  const rows = [...(patients.data ?? []), ...(staff.data ?? [])] as (Name & { user_id: string })[];
  return new Map(rows.map((row) => [row.user_id, row]));
}

const withNames = (messages: Message[], names: Map<string, Name>): Message[] =>
  messages.map((message) => ({
    ...message,
    sender: names.get(message.sender_id),
    recipient: names.get(message.recipient_id),
  }));

/** In case the live connection is down: a question about a patient should not wait for a reload. */
const FALLBACK_MS = 30_000;
const MOST_RECENT = 500;

/** The newest messages to and from the person who is signed in. */
export function useMessages() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['messages', user?.id],
    queryFn: async () => {
      if (!user?.id) throw new Error('No user context');

      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
        .order('created_at', { ascending: false })
        .limit(MOST_RECENT);

      if (error) throw error;
      const messages = data as Message[];
      if (messages.length === 0) return messages;
      const people = new Set(messages.flatMap((m) => [m.sender_id, m.recipient_id]));
      return withNames(messages, await namesOf([...people]));
    },
    refetchInterval: FALLBACK_MS,
    enabled: !!user?.id,
  });
}

// Hook to fetch conversation thread
export function useConversation(otherUserId: string | null) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['conversation', user?.id, otherUserId],
    queryFn: async () => {
      if (!user?.id || !otherUserId) return [] as Message[];

      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .or(
          `and(sender_id.eq.${user.id},recipient_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},recipient_id.eq.${user.id})`
        )
        // The newest ones: a long conversation must not stop at its beginning.
        .order('created_at', { ascending: false })
        .limit(MOST_RECENT);

      if (error) throw error;
      const messages = (data as Message[]).reverse();
      return withNames(messages, await namesOf([user.id, otherUserId]));
    },
    refetchInterval: FALLBACK_MS,
    enabled: !!user?.id && !!otherUserId,
  });
}

/** Resolves once the message is saved. It rejects when it was not, so that the page keeps the text. */
export function useSendMessage() {
  const { user, hospital, profile, primaryRole } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (params: SendMessageParams) => {
      if (!user?.id) throw new Error('No user context');
      if (!hospital?.id) throw new Error('No hospital context');

      const message: TablesInsert<'messages'> = {
        hospital_id: hospital.id,
        sender_id: user.id,
        recipient_id: params.recipient_id,
        subject: params.subject || null,
        content: params.content,
        parent_message_id: params.parent_message_id || null,
      };
      const { data, error } = await supabase.from('messages').insert(message).select().single();
      if (error) throw error;

      // One notice until they have read what is waiting, not one for every line.
      const earlier = queryClient.getQueryData<Message[]>([
        'conversation',
        user.id,
        params.recipient_id,
      ]);
      const isWaiting = earlier?.some((m) => m.sender_id === user.id && !m.is_read);
      if (primaryRole && primaryRole !== 'patient' && !isWaiting) {
        const notice: TablesInsert<'notifications'> = {
          hospital_id: hospital.id,
          recipient_id: params.recipient_id,
          sender_id: user.id,
          type: 'message',
          category: 'communication',
          priority: 'normal',
          title: `Message from ${profile ? `${profile.first_name} ${profile.last_name}`.trim() : 'a colleague'}`,
          message: 'Open Messages to read it.',
          action_url: params.isPatient ? '/patient/messages' : '/messages',
        };
        const { error: noticeError } = await supabase.from('notifications').insert(notice);
        // The message itself is saved and counted as unread for them.
        if (noticeError) {
          console.error('Message notice was not saved:', sanitizeLogMessage(noticeError.message));
        }
      }
      return data;
    },
    onSuccess: (_, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['messages'] });
      return queryClient.invalidateQueries({
        queryKey: ['conversation', user?.id, variables.recipient_id],
      });
    },
    onError: (error) => {
      toast.error('Not sent', { description: 'Your message is still in the box. Try again.' });
      console.error(
        'Error sending message:',
        sanitizeLogMessage(error instanceof Error ? error.message : 'Unknown error')
      );
    },
  });
}

// Hook to mark messages as read
export function useMarkAsRead() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (messageIds: string[]) => {
      if (!user?.id) throw new Error('No user context');

      const { error } = await supabase
        .from('messages')
        .update({
          is_read: true,
          read_at: new Date().toISOString(),
        })
        .eq('recipient_id', user.id)
        .in('id', messageIds);

      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['messages'] });
      void queryClient.invalidateQueries({ queryKey: ['conversation'] });
      void queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
    },
  });
}

// Hook to get unread message count
export function useUnreadMessagesCount() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['unread-messages-count', user?.id],
    queryFn: async () => {
      if (!user?.id) return 0;

      const { count, error } = await supabase
        .from('messages')
        .select('*', { count: 'exact', head: true })
        .eq('recipient_id', user.id)
        .eq('is_read', false);

      if (error) throw error;
      return count || 0;
    },
    refetchInterval: 60_000,
    enabled: !!user?.id,
  });
}

// Hook for real-time message updates
export function useMessagesRealtime() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user?.id) return;

    const channel = supabase
      .channel(`messages:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `recipient_id=eq.${user.id}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['messages'] });
          void queryClient.invalidateQueries({ queryKey: ['conversation'] });
          void queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
        }
      )
      .subscribe();

    return () => void supabase.removeChannel(channel);
  }, [user?.id, queryClient]);
}

export interface MessageContact {
  user_id: string;
  first_name: string;
  last_name: string;
  role: string;
  /** Tells apart two patients with the same name. */
  mrn?: string;
}

const CARE_TEAM = ['doctor', 'nurse', 'receptionist', 'pharmacist', 'lab_technician'];

/** Who this person can write to: a patient to the care team, staff to colleagues and patients. */
export function useMessageContacts() {
  const { user, hospital, roles } = useAuth();
  const testRole = getDevTestRole(roles);
  const isPatient = (testRole ? [testRole] : roles).includes('patient');

  return useQuery({
    queryKey: ['message-contacts', user?.id, hospital?.id, isPatient],
    queryFn: async (): Promise<MessageContact[]> => {
      const configured = (import.meta.env.VITE_PATIENT_MESSAGE_ALLOWED_ROLES as string | undefined)
        ?.split(',')
        .map((role) => role.trim())
        .filter(Boolean);
      const allowed = isPatient ? (configured?.length ? configured : CARE_TEAM) : null;

      const profiles = await supabase
        .from('profiles')
        .select('user_id, first_name, last_name')
        .eq('hospital_id', hospital!.id)
        .eq('is_active', true);
      if (profiles.error) throw profiles.error;
      const people = (profiles.data as (Name & { user_id: string | null })[]).filter(
        (person): person is Name & { user_id: string } =>
          !!person.user_id && person.user_id !== user!.id
      );

      const held = await supabase
        .from('user_roles')
        .select('user_id, role')
        .in(
          'user_id',
          people.map((person) => person.user_id)
        );
      if (held.error) throw held.error;
      const roleOf = new Map<string, string>();
      for (const { user_id, role } of held.data as { user_id: string; role: string }[]) {
        const canBeChosen = allowed ? allowed.includes(role) : role !== 'patient';
        if (canBeChosen && !roleOf.has(user_id)) roleOf.set(user_id, role);
      }
      const staff = people.flatMap((person) => {
        const role = roleOf.get(person.user_id);
        return role ? [{ ...person, role }] : [];
      });
      if (isPatient) return staff;

      const patients = await supabase
        .from('patients')
        .select('user_id, first_name, last_name, mrn')
        .eq('hospital_id', hospital!.id)
        .not('user_id', 'is', null)
        .order('first_name');
      if (patients.error) throw patients.error;
      return [
        ...staff,
        ...(patients.data as Omit<MessageContact, 'role'>[]).map((patient) => ({
          ...patient,
          role: 'patient',
        })),
      ];
    },
    enabled: !!user?.id && !!hospital?.id,
  });
}
