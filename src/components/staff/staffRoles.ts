import { supabase } from '@/integrations/supabase/client';
import type { UserRole } from '@/types/auth';
import { recordActivity } from '@/utils/auditLogQueue';

export interface StaffMember {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  roles: UserRole[];
  created_at: string;
}

/** Its message is written for the admin; any other error is not. */
export class StaffChangeError extends Error {}

interface RoleChange {
  hospitalId: string;
  /** The signed-in admin. */
  actorId: string;
  /** The person's sign-in id, `profiles.user_id`. */
  userId: string;
  /** Every staff role the person must have afterwards. */
  wanted: UserRole[];
  action: 'staff_role_change' | 'staff_deactivate' | 'staff_access_restored';
  reason?: string;
}

const NOTHING_CHANGED = 'Nothing was changed. Try again.';

/**
 * Makes the person's staff roles in this hospital equal to `wanted`, and writes who changed what.
 * It never touches a `patient` role or another hospital, and never removes the last Admin.
 */
export async function changeStaffRoles({
  hospitalId,
  actorId,
  userId,
  wanted,
  action,
  reason,
}: RoleChange): Promise<{ added: UserRole[]; removed: UserRole[] }> {
  const { data, error } = await supabase
    .from('user_roles')
    .select('id, role')
    .eq('user_id', userId)
    .eq('hospital_id', hospitalId)
    .neq('role', 'patient');
  if (error || !data) {
    throw new StaffChangeError(`The current roles could not be read. ${NOTHING_CHANGED}`);
  }
  const current = data as { id: string; role: UserRole }[];

  const added = wanted.filter((role) => !current.some((row) => row.role === role));
  const leaving = current.filter((row) => !wanted.includes(row.role));
  const removed = leaving.map((row) => row.role);

  if (removed.includes('admin')) {
    const { count, error: countError } = await supabase
      .from('user_roles')
      .select('id', { count: 'exact', head: true })
      .eq('hospital_id', hospitalId)
      .eq('role', 'admin')
      .neq('user_id', userId);
    if (countError || count === null) {
      throw new StaffChangeError(`The other admins could not be checked. ${NOTHING_CHANGED}`);
    }
    if (count === 0) {
      throw new StaffChangeError(
        'This is the only administrator. Give someone else that role first. Nothing was changed.'
      );
    }
  }

  const log = (done: { added: UserRole[]; removed: UserRole[] }) =>
    recordActivity({
      user_id: actorId,
      hospital_id: hospitalId,
      action_type: action,
      entity_type: 'user_roles',
      entity_id: userId,
      old_values: { roles: current.map((row) => row.role) },
      new_values: {
        roles: [
          ...current.map((row) => row.role).filter((role) => !done.removed.includes(role)),
          ...done.added,
        ],
      },
      details: { added: done.added, removed: done.removed, ...(reason && { reason }) },
      severity: 'warning',
    });

  if (added.length > 0) {
    const { error: addError } = await supabase
      .from('user_roles')
      .insert(added.map((role) => ({ user_id: userId, role, hospital_id: hospitalId })));
    if (addError) throw new StaffChangeError(NOTHING_CHANGED);
  }

  if (leaving.length > 0) {
    // A delete that the access rules refuse returns no error, only fewer rows.
    const { data: gone, error: removeError } = await supabase
      .from('user_roles')
      .delete()
      .in(
        'id',
        leaving.map((row) => row.id)
      )
      .eq('hospital_id', hospitalId)
      .select('id');
    if (removeError || (gone?.length ?? 0) < leaving.length) {
      const goneIds = new Set((gone ?? []).map((row: { id: string }) => row.id));
      const reallyRemoved = leaving.filter((row) => goneIds.has(row.id)).map((row) => row.role);
      if (added.length + reallyRemoved.length > 0) void log({ added, removed: reallyRemoved });
      throw new StaffChangeError(
        added.length + reallyRemoved.length > 0
          ? 'Only some of the roles were changed. The list shows the roles as they are now.'
          : NOTHING_CHANGED
      );
    }
  }

  if (added.length + removed.length > 0) void log({ added, removed });
  return { added, removed };
}

export interface KnownPerson {
  user_id: string;
  name: string;
  roles: UserRole[];
}

/**
 * Someone who already has a sign-in at this hospital. A join link makes a new account, so it
 * fails for them. Returns null for a new person; throws when it cannot tell.
 */
export async function findPersonByEmail(
  hospitalId: string,
  email: string
): Promise<KnownPerson | null> {
  const { data: person, error } = await supabase
    .from('profiles')
    .select('user_id, first_name, last_name')
    .eq('hospital_id', hospitalId)
    .eq('email', email)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!person) return null;

  const { data: roles, error: rolesError } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', person.user_id)
    .eq('hospital_id', hospitalId)
    .neq('role', 'patient');
  if (rolesError) throw rolesError;
  return {
    user_id: person.user_id,
    name: `${person.first_name} ${person.last_name}`,
    roles: (roles ?? []).map((row: { role: UserRole }) => row.role),
  };
}
