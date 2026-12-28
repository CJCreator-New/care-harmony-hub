import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const account = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
  complete: {
    isAuthenticated: true,
    isLoading: false,
    isProfileReady: true,
    hasAccountLoadError: false,
    user: { id: 'user-1' },
    profile: { user_id: 'user-1', hospital_id: 'h1', first_name: 'Asha', last_name: 'Rao' },
    hospital: { id: 'h1', name: 'City Hospital' },
    roles: ['nurse'],
    primaryRole: 'nurse',
    pendingRoleSelection: false,
    logout: vi.fn(),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ ...account.complete, ...account.current }),
}));
vi.mock('@/lib/hooks/auth/useMfaAssurance', () => ({
  useMfaAssurance: () => ({ decision: 'allow' }),
}));
vi.mock('@/components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/pages/settings/UserProfilePage', () => ({ default: () => <p>THE_PAGE</p> }));

const { protectedRoutes, publicRoutes } = await import('@/routes/routeDefinitions');

function open(state: Record<string, unknown>) {
  account.current = state;
  const route = [...protectedRoutes, ...publicRoutes].find(({ path }) => path === '/profile')!;
  render(
    <MemoryRouter initialEntries={['/profile']}>
      <Routes>
        <Route path="/profile" element={route.element} />
        <Route path="/hospital/account-setup" element={<p>REGISTER_A_HOSPITAL</p>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('who is asked to register a hospital', () => {
  afterEach(() => cleanup());

  it('asks somebody whose account belongs to no hospital', () => {
    open({
      profile: { user_id: 'user-1', hospital_id: null },
      hospital: null,
      roles: [],
      primaryRole: null,
    });
    expect(screen.getByText('REGISTER_A_HOSPITAL')).toBeInTheDocument();
  });

  it('tells a colleague without a role to wait for one, also when the hospital is hidden', () => {
    open({ hospital: null, roles: [], primaryRole: null });
    expect(screen.getByText('You have no role yet')).toBeInTheDocument();
  });

  it.each([
    ['nothing', { profile: null, hospital: null, roles: [] }],
    ['no hospital', { hospital: null, roles: [] }],
    ['no roles', { roles: [] }],
  ])('says that the account could not be loaded when a failed read left %s', (_left, state) => {
    open({ ...state, primaryRole: null, hasAccountLoadError: true });
    expect(screen.getByText('Your account could not be loaded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('keeps the page open when only a later refresh of the account fails', async () => {
    open({ hasAccountLoadError: true });
    expect(await screen.findByText('THE_PAGE')).toBeInTheDocument();
  });
});
