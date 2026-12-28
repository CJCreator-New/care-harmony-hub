import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useStaffInvitations, mapInvitationInsertError } from '@/hooks/useStaffInvitations';
import { schemaProblems } from '../../../tests/support/schema';

const mockInvoke = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: { invoke: (...args: unknown[]) => mockInvoke(...args) },
    from: (...args: unknown[]) => mockFrom(...args),
  },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-admin' },
    profile: { id: 'profile-admin', hospital_id: 'hospital-1' },
  }),
}));

/** Chainable query builder; terminal calls resolve like PostgREST. */
function makeBuilder(terminal: { maybeSingle?: unknown; single?: unknown } = {}) {
  const builder: Record<string, unknown> = {};
  for (const method of ['select', 'eq', 'neq', 'in', 'insert', 'update', 'order']) {
    builder[method] = vi.fn(() => builder);
  }
  builder.maybeSingle = vi
    .fn()
    .mockResolvedValue(terminal.maybeSingle ?? { data: null, error: null });
  builder.single = vi
    .fn()
    .mockResolvedValue(
      terminal.single ?? { data: { id: 'invite-new', token: 'token-new' }, error: null }
    );
  return builder as Record<string, ReturnType<typeof vi.fn>>;
}

describe('useStaffInvitations.acceptInvitation (FUNC-21)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends the body accept-invitation-signup expects (token, password, firstName, lastName)', async () => {
    mockInvoke.mockResolvedValue({
      data: { success: true, requires_login: true, user_id: 'user-1' },
      error: null,
    });

    const { result } = renderHook(() => useStaffInvitations());

    let outcome: Awaited<ReturnType<typeof result.current.acceptInvitation>> | undefined;
    await act(async () => {
      outcome = await result.current.acceptInvitation({
        token: 'token-123',
        password: 'StrongP@ss1',
        firstName: 'Alex',
        lastName: 'Rivers',
      });
    });

    expect(mockInvoke).toHaveBeenCalledWith('accept-invitation-signup', {
      body: {
        token: 'token-123',
        password: 'StrongP@ss1',
        firstName: 'Alex',
        lastName: 'Rivers',
      },
    });
    // The old contract sent a userId, which the server's zod schema rejects.
    const sentBody = (mockInvoke.mock.calls[0][1] as { body: Record<string, unknown> }).body;
    expect(sentBody).not.toHaveProperty('userId');
    expect(outcome?.error).toBeNull();
    expect(outcome?.data).toMatchObject({ success: true, user_id: 'user-1' });
  });

  it('returns the server error text when the function responds with a non-2xx status', async () => {
    // supabase-js resolves with { error } for HTTP errors; the body is on error.context.
    mockInvoke.mockResolvedValue({
      data: null,
      error: Object.assign(new Error('Edge Function returned a non-2xx status code'), {
        context: new Response(
          JSON.stringify({ error: 'Too many attempts. Please try again later.' }),
          {
            status: 429,
            headers: { 'Content-Type': 'application/json' },
          }
        ),
      }),
    });

    const { result } = renderHook(() => useStaffInvitations());

    let outcome: Awaited<ReturnType<typeof result.current.acceptInvitation>> | undefined;
    await act(async () => {
      outcome = await result.current.acceptInvitation({
        token: 'token-123',
        password: 'StrongP@ss1',
        firstName: 'Alex',
        lastName: 'Rivers',
      });
    });

    expect(outcome?.error).toBe('Too many attempts. Please try again later.');
  });

  it('reports a failure body with success false as an error', async () => {
    mockInvoke.mockResolvedValue({ data: { error: 'Unable to accept invitation' }, error: null });

    const { result } = renderHook(() => useStaffInvitations());

    let outcome: Awaited<ReturnType<typeof result.current.acceptInvitation>> | undefined;
    await act(async () => {
      outcome = await result.current.acceptInvitation({
        token: 'token-123',
        password: 'StrongP@ss1',
        firstName: 'Alex',
        lastName: 'Rivers',
      });
    });

    expect(outcome?.error).toBe('Unable to accept invitation');
  });
});

describe('useStaffInvitations.createInvitation (FUNC-21)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    // .env.test enables the E2E mock path; these tests exercise the real insert.
    vi.stubEnv('VITE_E2E_MOCK_AUTH', 'false');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
  });

  it('records invited_by as the inviter profile id, not the auth user id', async () => {
    const builder = makeBuilder();
    mockFrom.mockReturnValue(builder);

    const { result } = renderHook(() => useStaffInvitations());

    await act(async () => {
      await result.current.createInvitation({ email: 'Nurse@Hospital.test', role: 'nurse' });
    });

    expect(builder.insert).toHaveBeenCalledWith({
      hospital_id: 'hospital-1',
      email: 'nurse@hospital.test',
      role: 'nurse',
      invited_by: 'profile-admin',
    });
  });

  it('ignores the E2E mock bypass in production builds (no fake success without a DB row)', async () => {
    vi.stubEnv('PROD', true);
    localStorage.setItem('e2e-mock-auth-user', '{"id":"stray"}');
    const builder = makeBuilder();
    mockFrom.mockReturnValue(builder);

    const { result } = renderHook(() => useStaffInvitations());

    let outcome: Awaited<ReturnType<typeof result.current.createInvitation>> | undefined;
    await act(async () => {
      outcome = await result.current.createInvitation({
        email: 'nurse@hospital.test',
        role: 'nurse',
      });
    });

    expect(builder.insert).toHaveBeenCalled();
    expect(outcome?.data).toMatchObject({ id: 'invite-new' });
    expect(outcome?.data).not.toMatchObject({ id: 'mock-invitation-id' });
  });

  it('keeps the E2E mock bypass outside production builds', async () => {
    vi.stubEnv('PROD', false);
    localStorage.setItem('e2e-mock-auth-user', '{"id":"e2e"}');
    const builder = makeBuilder();
    mockFrom.mockReturnValue(builder);

    const { result } = renderHook(() => useStaffInvitations());

    let outcome: Awaited<ReturnType<typeof result.current.createInvitation>> | undefined;
    await act(async () => {
      outcome = await result.current.createInvitation({
        email: 'nurse@hospital.test',
        role: 'nurse',
      });
    });

    expect(builder.insert).not.toHaveBeenCalled();
    expect(outcome?.data).toMatchObject({ id: 'mock-invitation-id' });
  });
});

describe('mapInvitationInsertError (FUNC-21)', () => {
  it('maps the unique-invitation violation (23505) to a readable message, not the raw database text', () => {
    expect(
      mapInvitationInsertError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "unique_pending_invitation"',
      })
    ).toBe(
      'This email already has an invitation. Make a new join link for it in the list of invitations.'
    );
  });

  it('never shows other database text', () => {
    for (const cause of [{ code: '42501', message: 'permission denied' }, null]) {
      expect(mapInvitationInsertError(cause)).toBe('The invitation was not saved. Try again.');
    }
  });
});

describe('useStaffInvitations.getInvitationByToken (EDGE-23 / FUNC-21)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the server reason for a non-2xx response instead of the generic supabase text', async () => {
    mockInvoke.mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: new Response(
          JSON.stringify({ error: 'Too many attempts. Please try again later.' }),
          {
            status: 429,
          }
        ),
      },
    });

    const { result } = renderHook(() => useStaffInvitations());

    let outcome: Awaited<ReturnType<typeof result.current.getInvitationByToken>> | undefined;
    await act(async () => {
      outcome = await result.current.getInvitationByToken('token-123');
    });

    expect(outcome?.data).toBeNull();
    expect(outcome?.error).toBe('Too many attempts. Please try again later.');
  });

  it('reports an invalid token (valid:false) without throwing on an empty body', async () => {
    mockInvoke.mockResolvedValue({ data: null, error: null });

    const { result } = renderHook(() => useStaffInvitations());

    let outcome: Awaited<ReturnType<typeof result.current.getInvitationByToken>> | undefined;
    await act(async () => {
      outcome = await result.current.getInvitationByToken('token-123');
    });

    expect(outcome).toEqual({ data: null, error: 'Invalid or expired invitation' });
  });
});

describe('useStaffInvitations, ending and renewing', () => {
  /** Each call to from() gets the next answer; the chain records what was asked. */
  const answers = (...results: { data: unknown; error: unknown }[]) => {
    const builders = results.map((result) => {
      const builder = makeBuilder();
      builder.delete = vi.fn(() => builder);
      Object.assign(builder, {
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
      });
      return builder;
    });
    builders.forEach((builder) => mockFrom.mockReturnValueOnce(builder));
    mockFrom.mockReturnValue({ insert: vi.fn().mockResolvedValue({ error: null }) });
    return builders;
  };

  beforeEach(() => {
    mockFrom.mockReset();
  });

  it('says that nothing was cancelled when the database changed no row', async () => {
    answers({ data: [], error: null });
    const { result } = renderHook(() => useStaffInvitations());
    const outcome = await act(() => result.current.cancelInvitation('invite-1', 'wrong person'));
    expect(outcome.error).toMatch(/no longer waiting/);
  });

  it('cancels a second invitation for an email that already has a cancelled one', async () => {
    const [update, remove] = answers(
      { data: null, error: { code: '23505', message: 'unique_pending_invitation' } },
      { data: [{ id: 'invite-2' }], error: null }
    );
    const { result } = renderHook(() => useStaffInvitations());
    const outcome = await act(() => result.current.cancelInvitation('invite-2'));
    expect(outcome.error).toBeNull();
    expect(update.update).toHaveBeenCalledWith({ status: 'cancelled' });
    expect(remove.delete).toHaveBeenCalled();
    expect(remove.eq).toHaveBeenCalledWith('status', 'pending');
  });

  it('returns the new link, or says that the old one still works', async () => {
    const row = { token: 'fresh', expires_at: '2026-03-24T09:00:00Z' };
    const [update] = answers({ data: [row], error: null }, { data: null, error: { code: 'x' } });
    const { result } = renderHook(() => useStaffInvitations());
    const renewed = await act(() => result.current.resendInvitation('invite-1'));
    expect(renewed.data).toEqual(row);
    expect(schemaProblems('staff_invitations', update.update.mock.calls[0][0], 'update')).toEqual(
      []
    );
    const failed = await act(() => result.current.resendInvitation('invite-1'));
    expect(failed.error).toMatch(/old link still works/);
  });
});
