import { useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { UserRole } from '@/types/auth';
import { getEdgeFunctionErrorMessage } from '@/lib/onboarding/edgeFunctionError';
import { recordActivity } from '@/utils/auditLogQueue';

export interface StaffInvitation {
  id: string;
  hospital_id: string;
  email: string;
  role: UserRole;
  invited_by: string;
  token: string;
  status: 'pending' | 'accepted' | 'expired' | 'cancelled';
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
  inviter?: {
    first_name: string;
    last_name: string;
  };
}

interface CreateInvitationParams {
  email: string;
  role: UserRole;
}

const ALREADY_INVITED =
  'This email already has an invitation. Make a new join link for it in the list of invitations.';
const NOT_WAITING = 'This invitation is no longer waiting. Reload the list.';

/**
 * Turns a PostgREST error from an invitation insert into a message for the
 * admin. `staff_invitations` has UNIQUE (hospital_id, email, status), so any
 * earlier invitation for the same email and status blocks a new one (23505).
 * The raw database text is not shown.
 */
export function mapInvitationInsertError(
  err: { code?: string | null; message?: string | null } | null | undefined
): string {
  if (err?.code === '23505') {
    return ALREADY_INVITED;
  }
  return 'The invitation was not saved. Try again.';
}

interface AcceptInvitationParams {
  token: string;
  password: string;
  firstName: string;
  lastName: string;
}

export function useStaffInvitations() {
  const { profile, user } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchInvitations = useCallback(async () => {
    if (!profile?.hospital_id) return [];

    setIsLoading(true);
    setError(null);

    try {
      const { data, error: fetchError } = await supabase
        .from('staff_invitations')
        .select(
          `
          *,
          inviter:profiles!staff_invitations_invited_by_fkey(first_name, last_name)
        `
        )
        .eq('hospital_id', profile.hospital_id)
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;
      return (data || []) as StaffInvitation[];
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch invitations';
      setError(message);
      return [];
    } finally {
      setIsLoading(false);
    }
  }, [profile?.hospital_id]);

  const createInvitation = useCallback(
    async ({ email, role }: CreateInvitationParams) => {
      if (!profile?.hospital_id || !profile?.id) {
        return { error: 'Not authenticated or no hospital' };
      }

      setIsLoading(true);
      setError(null);

      try {
        // Check if invitation already exists
        const { data: existing, error: existingError } = await supabase
          .from('staff_invitations')
          .select('id')
          .eq('hospital_id', profile.hospital_id)
          .eq('email', email.toLowerCase())
          .eq('status', 'pending')
          .maybeSingle();

        if (existingError) throw new Error(mapInvitationInsertError(existingError));
        if (existing) {
          throw new Error(ALREADY_INVITED);
        }

        // Handle E2E Mock Auth where the profile ID doesn't exist in the database
        // Never in production builds: a stray localStorage key must not turn a real
        // insert into a fake success (FUNC-21).
        const isE2EMockMode =
          !import.meta.env.PROD &&
          (import.meta.env.VITE_E2E_MOCK_AUTH === 'true' ||
            (typeof window !== 'undefined' && !!localStorage.getItem('e2e-mock-auth-user')));
        if (isE2EMockMode) {
          return {
            data: {
              id: 'mock-invitation-id',
              hospital_id: profile.hospital_id,
              email: email.toLowerCase(),
              role,
              invited_by: profile.id,
              status: 'pending',
              token: 'mock-token',
              expires_at: new Date(Date.now() + 86400000).toISOString(),
              created_at: new Date().toISOString(),
              accepted_at: null,
            },
            error: null,
          };
        }

        const { data, error: insertError } = await supabase
          .from('staff_invitations')
          .insert({
            hospital_id: profile.hospital_id,
            email: email.toLowerCase(),
            role,
            invited_by: profile.id,
          })
          .select()
          .single();

        if (insertError) throw new Error(mapInvitationInsertError(insertError));

        return { data, error: null };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to create invitation';
        setError(message);
        return { error: message };
      } finally {
        setIsLoading(false);
      }
    },
    [profile?.hospital_id, profile?.id]
  );

  const cancelInvitation = useCallback(
    async (invitationId: string, reason?: string) => {
      if (!profile?.hospital_id) {
        return { error: 'Not authenticated or no hospital' };
      }

      setIsLoading(true);
      setError(null);

      try {
        // A refused update returns no error, only no row.
        let { data: ended, error: updateError } = await supabase
          .from('staff_invitations')
          .update({ status: 'cancelled' })
          .eq('id', invitationId)
          .eq('hospital_id', profile.hospital_id)
          .eq('status', 'pending')
          .select('id');

        // Only one cancelled invitation can be kept for an email address. The activity log keeps both.
        if (updateError?.code === '23505') {
          ({ data: ended, error: updateError } = await supabase
            .from('staff_invitations')
            .delete()
            .eq('id', invitationId)
            .eq('hospital_id', profile.hospital_id)
            .eq('status', 'pending')
            .select('id'));
        }

        if (updateError) throw new Error('Nothing was changed. Try again.');
        if (!ended?.length) throw new Error(NOT_WAITING);

        if (user?.id) {
          void recordActivity({
            user_id: user.id,
            hospital_id: profile.hospital_id,
            action_type: 'STAFF_INVITATION_CANCELLED',
            entity_type: 'staff_invitations',
            entity_id: invitationId,
            details: { reason: reason?.trim() || null },
          });
        }

        return { error: null };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to cancel invitation';
        setError(message);
        return { error: message };
      } finally {
        setIsLoading(false);
      }
    },
    [profile?.hospital_id, user?.id]
  );

  const resendInvitation = useCallback(
    async (invitationId: string) => {
      if (!profile?.hospital_id) {
        return { error: 'Not authenticated or no hospital' };
      }

      setIsLoading(true);
      setError(null);

      try {
        // Update expiration and generate new token
        const { data, error: updateError } = await supabase
          .from('staff_invitations')
          .update({
            expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            token: crypto.randomUUID(),
          })
          .eq('id', invitationId)
          .eq('hospital_id', profile.hospital_id)
          .eq('status', 'pending')
          .select('token, expires_at');

        if (updateError) throw new Error('The old link still works. Try again.');
        if (!data?.length) throw new Error(NOT_WAITING);

        return { data: data[0] as { token: string; expires_at: string }, error: null };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'The old link still works. Try again.';
        setError(message);
        return { error: message };
      } finally {
        setIsLoading(false);
      }
    },
    [profile?.hospital_id]
  );

  const getInvitationByToken = useCallback(async (token: string) => {
    try {
      const { data, error } = await supabase.functions.invoke('validate-invitation-token', {
        body: { token },
      });

      if (error) {
        // Non-2xx (rate limit, origin, server error): show the function's own text.
        return {
          data: null,
          error: await getEdgeFunctionErrorMessage(error, 'Invalid or expired invitation'),
        };
      }

      if (!data?.valid) {
        return { data: null, error: data?.error || 'Invalid or expired invitation' };
      }

      return { data: data.invitation, error: null };
    } catch (err) {
      const message = await getEdgeFunctionErrorMessage(err, 'Invalid or expired invitation');
      return { data: null, error: message };
    }
  }, []);

  /**
   * Accepts an invitation by creating the invitee's account. The body matches the
   * `accept-invitation-signup` contract: the server creates the user itself from
   * the invited email, so the client sends the password and name, not a user id.
   */
  const acceptInvitation = useCallback(
    async ({ token, password, firstName, lastName }: AcceptInvitationParams) => {
      // Delegate the entire acceptance (user creation, profile, role assignment,
      // invitation status) to the edge function, which calls the
      // accept_staff_invitation RPC. The client never writes user_roles itself.
      try {
        const { data, error: invokeError } = await supabase.functions.invoke(
          'accept-invitation-signup',
          { body: { token, password, firstName, lastName } }
        );

        if (invokeError) {
          return {
            data: null,
            error: await getEdgeFunctionErrorMessage(invokeError, 'Failed to accept invitation'),
          };
        }
        if (!data?.success) {
          return { data: null, error: data?.error || 'Failed to accept invitation' };
        }

        return { data, error: null };
      } catch (err) {
        return {
          data: null,
          error: await getEdgeFunctionErrorMessage(err, 'Failed to accept invitation'),
        };
      }
    },
    []
  );

  return {
    isLoading,
    error,
    fetchInvitations,
    createInvitation,
    cancelInvitation,
    resendInvitation,
    getInvitationByToken,
    acceptInvitation,
  };
}
