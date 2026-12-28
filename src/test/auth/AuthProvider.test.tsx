import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { registerUnsentWork } from '@/lib/session/unsentWork';
import { forgetWaitingActivity, recordActivity, waitingActivityCount } from '@/utils/auditLogQueue';

const steps = vi.hoisted(() => [] as string[]);
const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
}));
const rpc = vi.hoisted(() => vi.fn());
const insert = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth,
    rpc,
    from: () => {
      const query: Record<string, unknown> = {
        insert,
        maybeSingle: async () => ({ data: null, error: null }),
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve({ data: [], error: null }).then(resolve),
      };
      query.select = query.eq = () => query;
      return query;
    },
  },
}));
vi.mock('@/lib/security/purgeClientState', () => ({
  purgeClientState: async () => void steps.push('purge'),
}));
vi.mock('@/lib/monitoring/sentry', () => ({ setUser: vi.fn(), clearUser: vi.fn() }));

/** What `log_security_event` takes in the live database. One more, and the call is refused. */
const EVENT_ARGS = ['p_details', 'p_event_type', 'p_severity', 'p_user_agent', 'p_user_id'];
const person = { id: 'auth-1', email: 'asha@example.org' };
const session = { access_token: 'x', user: person };

const start = async () => {
  const { result } = renderHook(() => useAuth(), {
    wrapper: ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>,
  });
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  return result;
};

beforeEach(() => {
  vi.stubEnv('VITE_E2E_MOCK_AUTH', 'false');
  vi.stubGlobal('fetch', vi.fn());
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  steps.length = 0;
  for (const mock of [...Object.values(auth), rpc, insert]) mock.mockReset();
  auth.getSession.mockResolvedValue({ data: { session: null } });
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  auth.signOut.mockImplementation(async () => {
    steps.push('sign out');
    return { error: null };
  });
  rpc.mockImplementation(async (_name: string, args: { p_event_type: string }) => {
    steps.push(args.p_event_type);
    return { error: null };
  });
});
afterEach(() => {
  registerUnsentWork(null);
  forgetWaitingActivity();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sign-in', () => {
  it('signs in, records it, and calls no outside address', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { user: person, session }, error: null });
    const result = await start();
    await act(async () => {
      expect(await result.current.login('asha@example.org', 'secret')).toEqual({ error: null });
    });
    expect(steps).toEqual(['login_success']);
    expect(EVENT_ARGS).toEqual(expect.arrayContaining(Object.keys(rpc.mock.calls[0][1])));
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['a wrong password', { status: 400, message: 'Invalid login credentials' }],
    ['too many attempts', { status: 429, message: 'Request rate limit reached' }],
  ])('passes on the refusal for %s', async (_name, error) => {
    auth.signInWithPassword.mockResolvedValue({ data: { user: null, session: null }, error });
    const result = await start();
    await act(async () => {
      expect(await result.current.login('asha@example.org', 'wrong')).toEqual({ error });
    });
    expect(result.current.isAuthenticated).toBe(false);
    expect(steps).toEqual(['login_failure']);
    expect(EVENT_ARGS).toEqual(expect.arrayContaining(Object.keys(rpc.mock.calls[0][1])));
  });
});

describe('sign-up', () => {
  it('stops a weak password before it is sent', async () => {
    const result = await start();
    const { error } = await result.current.signup('asha@example.org', 'short', 'Asha', 'Rao');
    expect(error?.message).toContain('at least 12 characters');
    expect(auth.signUp).not.toHaveBeenCalled();
  });
});

describe('sign-out', () => {
  beforeEach(() => {
    auth.getSession.mockResolvedValue({ data: { session } });
  });

  it('sends unsent work and the waiting log entries while the session still works', async () => {
    let items = ['Vitals for Asha'];
    registerUnsentWork({
      list: () => items,
      send: async () => {
        steps.push('unsent work');
        items = [];
      },
      subscribe: () => () => undefined,
    });
    insert.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await recordActivity({ user_id: 'auth-1', action_type: 'patient_view' });
    insert.mockImplementation(async () => {
      steps.push('log entry');
      return { error: null, status: 201 };
    });

    const result = await start();
    expect(result.current.isAuthenticated).toBe(true);
    await act(() => result.current.logout());
    expect(steps).toEqual(['unsent work', 'logout', 'log entry', 'sign out', 'purge']);
    expect(waitingActivityCount()).toBe(0);
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('still signs out on this device when the server cannot be reached', async () => {
    auth.signOut.mockRejectedValueOnce(new Error('offline'));
    const result = await start();
    await act(() => result.current.logout());
    expect(auth.signOut).toHaveBeenLastCalledWith({ scope: 'local' });
    expect(steps.at(-1)).toBe('purge');
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('forgets waiting log entries when the session ends by itself', async () => {
    insert.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await recordActivity({ user_id: 'auth-1', action_type: 'patient_view' });
    await start();
    const [listener] = auth.onAuthStateChange.mock.calls[0];
    await act(() => listener('SIGNED_OUT', null));
    expect(waitingActivityCount()).toBe(0);
    expect(steps).toContain('purge');
  });
});
