import type { UserRole } from '@/types/auth';

/**
 * Checks if a role transition is valid (for role switching)
 */
export function isValidRoleTransition(
  fromRole: UserRole,
  toRole: UserRole,
  userRoles: UserRole[]
): {
  valid: boolean;
  reason?: string;
} {
  if (!userRoles.includes(fromRole)) {
    return { valid: false, reason: 'Current role not assigned to user' };
  }

  if (!userRoles.includes(toRole)) {
    return { valid: false, reason: 'Role not assigned to user' };
  }

  if (fromRole === toRole) {
    return { valid: false, reason: 'Already using this role' };
  }

  return { valid: true };
}
