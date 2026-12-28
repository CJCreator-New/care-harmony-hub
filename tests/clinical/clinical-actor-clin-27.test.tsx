/**
 * CLIN-27 regression: who acts was built from `profile.role` (does not exist) and `user.role`
 * (always 'authenticated'), with the tenant 'default-hospital' when none was known.
 *
 * `useClinicalActor()` takes a role the user holds and the user's own `profile.hospital_id`.
 * The pharmacy hooks have the same tests in src/test/hooks/usePrescriptions.
 */
import { describe, expect, it } from 'vitest';

import { resolveClinicalActor } from '@/hooks/useClinicalActor';

describe('resolveClinicalActor', () => {
  it('uses a held role and the profile tenant, never user.role', () => {
    const r = resolveClinicalActor({
      userId: 'u',
      hospitalId: 'h',
      roles: ['pharmacist'],
      primaryRole: 'pharmacist',
    });
    expect(r.actor).toEqual({ id: 'u', hospitalId: 'h', role: 'pharmacist' });
  });

  it('prefers the acting role only when the user holds it', () => {
    const base = { userId: 'u', hospitalId: 'h', primaryRole: 'nurse' };
    expect(
      resolveClinicalActor({ ...base, roles: ['nurse', 'doctor'], actingRole: 'doctor' }).role
    ).toBe('doctor');
    expect(resolveClinicalActor({ ...base, roles: ['nurse'], actingRole: 'doctor' }).role).toBe(
      'nurse'
    );
  });

  it('fails closed with no tenant or no role', () => {
    expect(
      resolveClinicalActor({ userId: 'u', hospitalId: null, roles: ['doctor'] }).actor
    ).toBeNull();
    expect(resolveClinicalActor({ userId: 'u', hospitalId: 'h', roles: [] }).actor).toBeNull();
  });
});
