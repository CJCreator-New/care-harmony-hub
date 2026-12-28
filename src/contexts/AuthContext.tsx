import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
  ReactNode,
} from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { UserRole } from '@/types/auth';
import { sanitizeLogMessage } from '@/utils/sanitize';
import { deviceManager } from '@/utils/deviceManager';
import { passwordPolicyManager } from '@/utils/passwordPolicy';
import { biometricAuthManager } from '@/utils/biometricAuth';
import { useSessionTimeout } from '@/lib/hooks/auth';
import { setUser as setSentryUser, clearUser as clearSentryUser } from '@/lib/monitoring/sentry';
import { getDevTestRole } from '@/utils/devRoleSwitch';
import { sendUnsentWork } from '@/lib/session/unsentWork';
import { purgeClientState } from '@/lib/security/purgeClientState';
import { getEdgeFunctionErrorMessage } from '@/lib/onboarding/edgeFunctionError';

interface Profile {
  id: string;
  user_id: string;
  hospital_id: string | null;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  two_factor_enabled: boolean | null;
  two_factor_required?: boolean | null;
}

interface Hospital {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  phone: string | null;
  email: string | null;
  license_number: string | null;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  hospital: Hospital | null;
  roles: UserRole[];
  primaryRole: UserRole | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isProfileReady: boolean;
  login: (email: string, password: string) => Promise<{ error: Error | null }>;
  signup: (
    email: string,
    password: string,
    firstName: string,
    lastName: string
  ) => Promise<{ error: Error | null; userId?: string }>;
  logout: () => Promise<void>;
  /**
   * Creates the hospital for the signed-in account and makes it the first admin.
   * Pass the `userId` returned by `signup()`: the caller's React state can be
   * stale right after sign-up (FUNC-03), so it must not be relied on here.
   */
  createHospitalAndProfile: (
    hospitalData: Partial<Hospital>,
    userId?: string
  ) => Promise<{ error: Error | null }>;
  pendingRoleSelection: boolean;
  /**
   * @deprecated Derived from the retired custom-2FA flag `two_factor_enabled`.
   * Route enforcement uses Supabase Auth MFA via `useMfaAssurance` instead.
   */
  pendingTwoFactor: boolean;
  /** Re-fetch profile/roles for the current user (e.g. after enabling 2FA). */
  reloadProfile: () => Promise<void>;
  confirmRoleSelection: (targetRole: UserRole) => void;
  switchRole: (targetRole: UserRole) => Promise<{ error: Error | null }>;
  // Biometric authentication methods
  isBiometricAvailable: () => boolean;
  registerBiometric: (userName: string, userDisplayName: string) => Promise<boolean>;
  authenticateWithBiometric: () => Promise<boolean>;
  hasBiometricEnabled: () => Promise<boolean>;
  // Password policy methods
  validatePassword: (password: string) => Promise<{ isValid: boolean; errors: string[] }>;
  generateSecurePassword: () => string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export { AuthContext };

const ROLE_PRIORITY: UserRole[] = [
  'admin',
  'doctor',
  'nurse',
  'receptionist',
  'pharmacist',
  'lab_technician',
  'patient',
];

const E2E_MOCK_AUTH_STORAGE_KEY = 'e2e-mock-auth-user';
// SECURITY: no credential literal in source. The mock-auth password is sourced from
// VITE_E2E_MOCK_PASSWORD (see .env.test) and only honoured in DEV builds. Mock auth
// itself additionally requires VITE_E2E_MOCK_AUTH === 'true'.
const E2E_MOCK_PASSWORD = import.meta.env.DEV ? (import.meta.env.VITE_E2E_MOCK_PASSWORD ?? '') : '';

type E2EMockUserConfig = {
  id: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  hospitalId: string;
};

const E2E_MOCK_USERS: Record<string, E2EMockUserConfig> = import.meta.env.DEV
  ? {
      'admin@testgeneral.com': {
        id: '00000000-0000-0000-0000-000000000010',
        firstName: 'Admin',
        lastName: 'User',
        role: 'admin',
        hospitalId: '00000000-0000-0000-0000-000000000001',
      },
      'doctor@testgeneral.com': {
        id: '00000000-0000-0000-0000-000000000011',
        firstName: 'Doctor',
        lastName: 'User',
        role: 'doctor',
        hospitalId: '00000000-0000-0000-0000-000000000001',
      },
      'nurse@testgeneral.com': {
        id: '00000000-0000-0000-0000-000000000012',
        firstName: 'Nurse',
        lastName: 'User',
        role: 'nurse',
        hospitalId: '00000000-0000-0000-0000-000000000001',
      },
      'reception@testgeneral.com': {
        id: '00000000-0000-0000-0000-000000000013',
        firstName: 'Reception',
        lastName: 'User',
        role: 'receptionist',
        hospitalId: '00000000-0000-0000-0000-000000000001',
      },
      'receptionist@testgeneral.com': {
        id: '00000000-0000-0000-0000-000000000013',
        firstName: 'Reception',
        lastName: 'User',
        role: 'receptionist',
        hospitalId: '00000000-0000-0000-0000-000000000001',
      },
      'pharmacy@testgeneral.com': {
        id: '00000000-0000-0000-0000-000000000014',
        firstName: 'Pharmacy',
        lastName: 'User',
        role: 'pharmacist',
        hospitalId: '00000000-0000-0000-0000-000000000001',
      },
      'pharmacist@testgeneral.com': {
        id: '00000000-0000-0000-0000-000000000014',
        firstName: 'Pharmacy',
        lastName: 'User',
        role: 'pharmacist',
        hospitalId: '00000000-0000-0000-0000-000000000001',
      },
      'lab@testgeneral.com': {
        id: '00000000-0000-0000-0000-000000000015',
        firstName: 'Lab',
        lastName: 'User',
        role: 'lab_technician',
        hospitalId: '00000000-0000-0000-0000-000000000001',
      },
      'labtech@testgeneral.com': {
        id: '00000000-0000-0000-0000-000000000015',
        firstName: 'Lab',
        lastName: 'User',
        role: 'lab_technician',
        hospitalId: '00000000-0000-0000-0000-000000000001',
      },
      'patient@testgeneral.com': {
        id: '00000000-0000-0000-0000-000000000016',
        firstName: 'Patient',
        lastName: 'User',
        role: 'patient',
        hospitalId: '00000000-0000-0000-0000-000000000001',
      },
    }
  : {};

const getE2EMockUser = (email: string): E2EMockUserConfig | null => {
  const normalizedEmail = email.trim().toLowerCase();
  return E2E_MOCK_USERS[normalizedEmail] ?? null;
};

const PREFERRED_ROLE_STORAGE_KEY = 'preferredRole';

const getStoredPreferredRole = (): UserRole | null => {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(PREFERRED_ROLE_STORAGE_KEY);
    return stored ? (stored as UserRole) : null;
  } catch {
    return null;
  }
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hospital, setHospital] = useState<Hospital | null>(null);
  const [roles, setRoles] = useState<UserRole[]>([]);
  const [preferredRole, setPreferredRole] = useState<UserRole | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProfileReady, setIsProfileReady] = useState(false);
  const [pendingRoleSelection, setPendingRoleSelection] = useState(false);
  // SECURITY: Mock auth must NEVER be active in a production build, even if the env
  // var is accidentally set. Guard at runtime so a misconfigured deploy fails closed.
  if (import.meta.env.PROD && import.meta.env.VITE_E2E_MOCK_AUTH === 'true') {
    throw new Error('E2E mock authentication cannot be enabled in production builds.');
  }
  const isE2EMockAuthEnabled =
    !import.meta.env.PROD &&
    typeof window !== 'undefined' &&
    import.meta.env.VITE_E2E_MOCK_AUTH === 'true';

  const applyE2EMockAuthState = useCallback((email: string, mockUser: E2EMockUserConfig) => {
    const nowIso = new Date().toISOString();
    const mockSupabaseUser = {
      id: mockUser.id,
      aud: 'authenticated',
      role: 'authenticated',
      email,
      email_confirmed_at: nowIso,
      phone: '',
      confirmation_sent_at: nowIso,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { first_name: mockUser.firstName, last_name: mockUser.lastName },
      identities: [],
      created_at: nowIso,
      updated_at: nowIso,
      is_anonymous: false,
    } as User;
    const mockSession = {
      access_token: `e2e-access-${mockUser.id}`,
      refresh_token: `e2e-refresh-${mockUser.id}`,
      expires_in: 60 * 60,
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
      token_type: 'bearer',
      user: mockSupabaseUser,
    } as Session;

    setUser(mockSupabaseUser);
    setSession(mockSession);
    setProfile({
      id: `profile-${mockUser.id}`,
      user_id: mockUser.id,
      hospital_id: mockUser.hospitalId,
      first_name: mockUser.firstName,
      last_name: mockUser.lastName,
      email,
      phone: null,
      avatar_url: null,
      two_factor_enabled: false,
    });
    setHospital({
      id: mockUser.hospitalId,
      name: 'Test General Hospital',
      address: '123 Test Street',
      city: 'Test City',
      state: 'TS',
      zip: '12345',
      phone: '(555) 123-4567',
      email: 'admin@testgeneral.com',
      license_number: 'LIC-E2E-001',
    });

    // Check for dev test role override in localStorage
    let effectiveRole = mockUser.role;
    try {
      const testRoleOverride = window.localStorage.getItem('testRole');
      if (testRoleOverride) {
        effectiveRole = testRoleOverride as UserRole;
      }
    } catch {
      // Ignore storage errors
    }

    setRoles([effectiveRole]);
    setPreferredRole(effectiveRole);
    setIsProfileReady(true);

    try {
      window.localStorage.setItem(E2E_MOCK_AUTH_STORAGE_KEY, email.trim().toLowerCase());
      window.localStorage.setItem(PREFERRED_ROLE_STORAGE_KEY, effectiveRole);
    } catch {
      // Ignore storage errors in mock mode
    }
  }, []);

  const resetAuthState = useCallback(() => {
    setUser(null);
    setSession(null);
    setProfile(null);
    setHospital(null);
    setRoles([]);
    setPreferredRole(null);
    setIsProfileReady(false);
    setPendingRoleSelection(false);
  }, []);

  // SECF-05: every logout path (manual, idle auto-logoff) ends with a full
  // client-state purge, and nothing in here may throw or block the logout.
  const logout = useCallback(async () => {
    if (isE2EMockAuthEnabled) {
      resetAuthState();
      await purgeClientState();
      clearSentryUser();
      return;
    }

    const userId = user?.id ?? null;

    // The purge below deletes readings that are only on this device. Sending them needs the session.
    await sendUnsentWork();

    // Hide PHI immediately; the network calls below can take a while offline.
    resetAuthState();
    clearSentryUser();

    if (userId) {
      try {
        await supabase.rpc('log_security_event', {
          p_user_id: userId,
          p_event_type: 'logout',
          p_user_agent: navigator.userAgent,
          p_details: {},
          p_severity: 'info',
        });
      } catch (error) {
        console.warn(
          'Logout audit event failed:',
          sanitizeLogMessage(error instanceof Error ? error.message : String(error))
        );
      }
    }

    // A global sign-out needs the network. If it fails (offline, 5xx), auth-js
    // keeps the session in storage, so fall back to a local-only sign-out so a
    // reload shows the login page instead of restoring the session.
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (error) {
      console.warn(
        'Sign-out failed, clearing local session only:',
        sanitizeLogMessage(error instanceof Error ? error.message : String(error))
      );
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // purgeClientState() below removes the stored session regardless.
      }
    }

    await purgeClientState();
  }, [isE2EMockAuthEnabled, resetAuthState, user]);

  // Initialize session timeout
  useSessionTimeout({ logout, isAuthenticated: !!session });

  const fetchUserData = useCallback(async (userId: string) => {
    try {
      // Fetch profile
      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (profileData) {
        setProfile(profileData as Profile);

        // Fetch hospital if profile has hospital_id
        if (profileData.hospital_id) {
          const { data: hospitalData } = await supabase
            .from('hospitals')
            .select('*')
            .eq('id', profileData.hospital_id)
            .maybeSingle();

          if (hospitalData) {
            setHospital(hospitalData as Hospital);
          }
        }
      }

      // Fetch roles
      const { data: rolesData } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId);

      if (rolesData) {
        const userRoles = rolesData.map((r) => r.role as UserRole);
        const devTestRole = getDevTestRole(userRoles);
        const effectiveRoles = devTestRole ? [devTestRole] : userRoles;

        setRoles(effectiveRoles);

        // If user has multiple roles and hasn't picked one this session,
        // gate them at the role-selection screen (mirrors mock auth behaviour).
        const stored = getStoredPreferredRole();
        const storedIsValid = stored && effectiveRoles.includes(stored);
        if (effectiveRoles.length > 1 && !storedIsValid) {
          setPendingRoleSelection(true);
        } else {
          setPendingRoleSelection(false);
        }

        if (devTestRole) {
          setPreferredRole(devTestRole);
          try {
            window.localStorage.setItem(PREFERRED_ROLE_STORAGE_KEY, devTestRole);
          } catch {
            // Ignore storage errors
          }
        }
      }
    } catch (error) {
      console.error(
        'Error fetching user data:',
        sanitizeLogMessage(error instanceof Error ? error.message : 'Unknown error')
      );
    } finally {
      setIsProfileReady(true);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    if (isE2EMockAuthEnabled) {
      try {
        const storedEmail = window.localStorage.getItem(E2E_MOCK_AUTH_STORAGE_KEY);
        if (storedEmail) {
          const storedMockUser = getE2EMockUser(storedEmail);
          if (storedMockUser) {
            applyE2EMockAuthState(storedEmail, storedMockUser);
          }
        } else {
          // No mock session stored — profile will never arrive, mark ready now
          // so ProtectedRoute never spins forever on a normal browser visit.
          if (isMounted) setIsProfileReady(true);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }

      return () => {
        isMounted = false;
      };
    }

    // Set up auth state listener first
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
      if (event === 'SIGNED_OUT') {
        // SECF-05: covers sign-outs that bypass logout() (token refresh
        // failure, LoginPage/2FA cancellation, explicit signOut calls).
        void purgeClientState();
      }
      if (!isMounted) return;

      setSession(currentSession);
      setUser(currentSession?.user ?? null);

      if (currentSession?.user) {
        // Use requestIdleCallback or microtask to avoid deadlock
        queueMicrotask(() => {
          if (isMounted && currentSession.user) {
            fetchUserData(currentSession.user.id);
          }
        });
      } else {
        setProfile(null);
        setHospital(null);
        setRoles([]);
      }
      setIsLoading(false);
    });

    // Then check for existing session
    supabase.auth
      .getSession()
      .then(({ data: { session: currentSession } }) => {
        if (!isMounted) return;
        setSession(currentSession);
        setUser(currentSession?.user ?? null);
        if (currentSession?.user) {
          fetchUserData(currentSession.user.id);
        } else {
          setIsProfileReady(true);
        }
        setIsLoading(false);
      })
      .catch((err) => {
        // Clear stale auth state and unblock the UI so routes can render.
        if (!isMounted) return;
        console.error(
          'getSession failed:',
          sanitizeLogMessage(err instanceof Error ? err.message : String(err))
        );
        void supabase.auth.signOut().catch(() => undefined);
        setSession(null);
        setUser(null);
        setProfile(null);
        setHospital(null);
        setRoles([]);
        setIsProfileReady(true);
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [applyE2EMockAuthState, fetchUserData, isE2EMockAuthEnabled]);

  useEffect(() => {
    if (roles.length === 0) {
      setPreferredRole(null);
      return;
    }

    const stored = getStoredPreferredRole();
    if (stored && roles.includes(stored)) {
      setPreferredRole(stored);
      return;
    }

    setPreferredRole(null);
  }, [roles]);

  const login = useCallback(
    async (email: string, password: string) => {
      if (isE2EMockAuthEnabled) {
        const mockUser = getE2EMockUser(email);
        if (!mockUser || password !== E2E_MOCK_PASSWORD) {
          return {
            error: new Error(
              !mockUser
                ? `Mock auth: no account for "${email}". Use one of the test emails (e.g. admin@testgeneral.com).`
                : `Mock auth: wrong password. Use "${E2E_MOCK_PASSWORD}" for all test accounts.`
            ),
          };
        }
        applyE2EMockAuthState(email, mockUser);
        return { error: null };
      }

      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          // Log failed login attempt
          await supabase.rpc('log_security_event', {
            p_user_id: null,
            p_event_type: 'login_failure',
            p_ip_address: null,
            p_user_agent: navigator.userAgent,
            p_details: { email, error: error.message },
            p_severity: 'warning',
          });
          return { error: error as Error };
        }

        if (data.user) {
          // Register device and log successful login
          const device = await deviceManager.registerDevice(data.user.id);
          await deviceManager.updateDeviceActivity(device?.device_id || '');

          await supabase.rpc('log_security_event', {
            p_user_id: data.user.id,
            p_event_type: 'login_success',
            p_device_id: device?.id,
            p_ip_address: null,
            p_user_agent: navigator.userAgent,
            p_details: { email },
            p_severity: 'info',
          });
        }

        return { error: null };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes('Failed to fetch') || message.includes('NetworkError')) {
          return {
            error: new Error(
              'Network error: unable to reach authentication server. Check your network or SUPABASE URL.'
            ),
          };
        }
        return { error: error as Error };
      }
    },
    [applyE2EMockAuthState, isE2EMockAuthEnabled]
  );

  const signup = useCallback(
    async (email: string, password: string, firstName: string, lastName: string) => {
      if (isE2EMockAuthEnabled) {
        if (!email || !password) {
          return { error: new Error('Email and password are required') };
        }

        const mockUserId = `e2e-signup-${Date.now()}`;
        const nowIso = new Date().toISOString();
        const mockSupabaseUser = {
          id: mockUserId,
          aud: 'authenticated',
          role: 'authenticated',
          email,
          email_confirmed_at: nowIso,
          phone: '',
          confirmation_sent_at: nowIso,
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: { first_name: firstName, last_name: lastName },
          identities: [],
          created_at: nowIso,
          updated_at: nowIso,
          is_anonymous: false,
        } as User;
        const mockSession = {
          access_token: `e2e-access-${mockUserId}`,
          refresh_token: `e2e-refresh-${mockUserId}`,
          expires_in: 60 * 60,
          expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
          token_type: 'bearer',
          user: mockSupabaseUser,
        } as Session;

        setUser(mockSupabaseUser);
        setSession(mockSession);
        setProfile({
          id: `profile-${mockUserId}`,
          user_id: mockUserId,
          hospital_id: '00000000-0000-0000-0000-000000000001',
          first_name: firstName,
          last_name: lastName,
          email,
          phone: null,
          avatar_url: null,
          two_factor_enabled: false,
        });
        setHospital({
          id: '00000000-0000-0000-0000-000000000001',
          name: 'Test General Hospital',
          address: '123 Test Street',
          city: 'Test City',
          state: 'TS',
          zip: '12345',
          phone: '(555) 123-4567',
          email: 'admin@testgeneral.com',
          license_number: 'LIC-E2E-001',
        });
        // Keep roles empty on initial signup so the normal role-setup flow applies.
        setRoles([]);
        setPreferredRole(null);
        return { error: null, userId: mockUserId };
      }

      try {
        // Validate password against policy
        const passwordValidation = await passwordPolicyManager.validatePassword(password);
        if (!passwordValidation.isValid) {
          return {
            error: new Error(
              `Password does not meet requirements: ${passwordValidation.errors.join(', ')}`
            ),
          };
        }

        const redirectUrl = `${window.location.origin}/dashboard`;

        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: redirectUrl,
            data: {
              first_name: firstName,
              last_name: lastName,
            },
          },
        });

        if (error) {
          // Log signup failure
          await supabase.rpc('log_security_event', {
            p_user_id: null,
            p_event_type: 'signup_failure',
            p_ip_address: null,
            p_user_agent: navigator.userAgent,
            p_details: { email, error: error.message },
            p_severity: 'warning',
          });
          return { error: error as Error };
        }

        // Create profile for the new user
        if (data.user) {
          const { error: profileError } = await supabase.from('profiles').insert({
            user_id: data.user.id,
            first_name: firstName,
            last_name: lastName,
            email: email,
          });

          if (profileError) {
            console.error('Error creating profile:', sanitizeLogMessage(profileError.message));
          }

          // Log successful signup
          await supabase.rpc('log_security_event', {
            p_user_id: data.user.id,
            p_event_type: 'signup_success',
            p_ip_address: null,
            p_user_agent: navigator.userAgent,
            p_details: { email },
            p_severity: 'info',
          });

          return { error: null, userId: data.user.id };
        }

        return { error: null };
      } catch (error) {
        return { error: error as Error };
      }
    },
    [isE2EMockAuthEnabled]
  );

  const createHospitalAndProfile = useCallback(
    async (hospitalData: Partial<Hospital>, userId?: string) => {
      if (isE2EMockAuthEnabled) {
        const adminRole: UserRole = 'admin';
        setHospital({
          id: hospital?.id || '00000000-0000-0000-0000-000000000001',
          name: hospitalData.name || hospital?.name || 'My Hospital',
          address: hospitalData.address || hospital?.address || null,
          city: hospitalData.city || hospital?.city || null,
          state: hospitalData.state || hospital?.state || null,
          zip: hospitalData.zip || hospital?.zip || null,
          phone: hospitalData.phone || hospital?.phone || null,
          email: hospitalData.email || hospital?.email || null,
          license_number: hospitalData.license_number || hospital?.license_number || null,
        });
        // In mock mode, once hospital setup is complete the creator must have admin access
        // so onboarding can continue without falling into the "no role" dead-end state.
        setRoles([adminRole]);
        setPreferredRole(adminRole);
        try {
          window.localStorage.setItem(PREFERRED_ROLE_STORAGE_KEY, adminRole);
        } catch {
          // Ignore storage errors
        }
        return { error: null };
      }

      // Prefer the id from signup(): React state captured by this callback can
      // still be null right after sign-up (FUNC-03 stale closure).
      const effectiveUserId = userId ?? user?.id ?? session?.user?.id;
      if (!effectiveUserId) return { error: new Error('Not authenticated') };

      try {
        // The server identifies the caller from the JWT. Without a session (for
        // example when email confirmation is still pending) the request would be
        // rejected as anonymous, so say what the user needs to do.
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData.session) {
          throw new Error(
            'Confirm your email address and sign in to finish creating your hospital.'
          );
        }

        const { data, error } = await supabase.functions.invoke('create-hospital-admin', {
          body: {
            name: hospitalData.name || 'My Hospital',
            address: hospitalData.address || null,
            city: hospitalData.city || null,
            state: hospitalData.state || null,
            zip: hospitalData.zip || null,
            phone: hospitalData.phone || null,
            email: hospitalData.email || null,
            license_number: hospitalData.license_number || null,
          },
        });

        if (error) {
          // Surface the server's `error` text (for example the 409 "already belongs
          // to a hospital" response) instead of supabase-js's generic message.
          throw new Error(
            await getEdgeFunctionErrorMessage(error, 'Could not create the hospital.')
          );
        }
        if (data?.error) {
          throw new Error(data.error);
        }

        await fetchUserData(effectiveUserId);

        return { error: null };
      } catch (error) {
        console.error(
          'Error creating hospital and profile:',
          sanitizeLogMessage(error instanceof Error ? error.message : 'Unknown error')
        );
        return { error: error as Error };
      }
    },
    [fetchUserData, hospital, isE2EMockAuthEnabled, session, user]
  );

  const primaryRole = useMemo(() => {
    if (preferredRole && roles.includes(preferredRole)) {
      return preferredRole;
    }
    if (roles.length === 0) return null;
    for (const role of ROLE_PRIORITY) {
      if (roles.includes(role)) return role;
    }
    return roles[0] ?? null;
  }, [preferredRole, roles]);

  // SECURITY: privileged clinical roles (admin/doctor) must enable 2FA before they can
  // access PHI. The requirement is server-authoritative (profiles.two_factor_required,
  // set by a trigger on user_roles) with a defensive client-side fallback on roles.
  // E2E mock auth is exempt so automated tests are not blocked.
  const pendingTwoFactor = useMemo(() => {
    if (isE2EMockAuthEnabled) return false;
    if (!profile) return false;
    const requiresTwoFactor =
      profile.two_factor_required === true ||
      roles.some((role) => role === 'admin' || role === 'doctor');
    return requiresTwoFactor && profile.two_factor_enabled !== true;
  }, [isE2EMockAuthEnabled, profile, roles]);

  const reloadProfile = useCallback(async () => {
    const effectiveUserId = user?.id ?? session?.user?.id;
    if (effectiveUserId) {
      await fetchUserData(effectiveUserId);
    }
  }, [fetchUserData, session, user]);

  // Lightweight synchronous confirm — used by RoleSelectionPage after the user
  // taps a role card. It sets preferredRole + persists it, then clears the gate.
  const confirmRoleSelection = useCallback(
    (targetRole: UserRole) => {
      if (!roles.includes(targetRole)) return;
      setPreferredRole(targetRole);
      setPendingRoleSelection(false);
      try {
        window.localStorage.setItem(PREFERRED_ROLE_STORAGE_KEY, targetRole);
      } catch {
        // ignore storage errors
      }
    },
    [roles]
  );

  const switchRole = useCallback(
    async (targetRole: UserRole) => {
      if (!roles.includes(targetRole)) {
        return { error: new Error('Role not assigned to user') };
      }

      try {
        if (user) {
          await supabase.rpc('log_security_event', {
            p_user_id: user.id,
            p_event_type: 'role_switch',
            p_user_agent: navigator.userAgent,
            p_details: { from: primaryRole, to: targetRole },
            p_severity: 'info',
          });
        }

        setPreferredRole(targetRole);
        try {
          window.localStorage.setItem(PREFERRED_ROLE_STORAGE_KEY, targetRole);
        } catch {
          // Ignore storage errors
        }

        return { error: null };
      } catch (error) {
        console.error(
          'Error switching role:',
          sanitizeLogMessage(error instanceof Error ? error.message : 'Unknown error')
        );
        return { error: error as Error };
      }
    },
    [primaryRole, roles, user]
  );

  useEffect(() => {
    if (user) {
      // Sentry gets the user ID, role and hospital only. E-mail is never sent.
      setSentryUser({
        id: user.id,
        role: primaryRole || undefined,
        hospitalId: profile?.hospital_id || hospital?.id || undefined,
      });
    } else {
      clearSentryUser();
    }
  }, [user, profile?.email, profile?.hospital_id, hospital?.id, primaryRole]);

  // Biometric authentication methods
  const isBiometricAvailable = useCallback(() => {
    return biometricAuthManager.isBiometricAvailable();
  }, []);

  const registerBiometric = useCallback(
    async (userName: string, userDisplayName: string) => {
      const currentUserId = user?.id;
      if (!currentUserId) return false;
      return await biometricAuthManager.registerBiometricCredential(
        currentUserId,
        userName,
        userDisplayName
      );
    },
    [user]
  );

  const authenticateWithBiometric = useCallback(async () => {
    const currentUserId = user?.id;
    if (!currentUserId) return false;
    return await biometricAuthManager.authenticateWithBiometric(currentUserId);
  }, [user]);

  const hasBiometricEnabled = useCallback(async () => {
    const currentUserId = user?.id;
    if (!currentUserId) return false;
    return await biometricAuthManager.hasBiometricEnabled(currentUserId);
  }, [user]);

  // Password policy methods
  const validatePassword = useCallback(
    async (password: string) => {
      return await passwordPolicyManager.validatePassword(password, hospital?.id || undefined);
    },
    [hospital?.id]
  );

  const generateSecurePassword = useCallback(() => {
    return passwordPolicyManager.generateSecurePassword();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        hospital,
        roles,
        primaryRole,
        isAuthenticated: !!session,
        isLoading,
        isProfileReady,
        pendingRoleSelection,
        pendingTwoFactor,
        reloadProfile,
        confirmRoleSelection,
        login,
        signup,
        logout,
        createHospitalAndProfile,
        switchRole,
        isBiometricAvailable,
        registerBiometric,
        authenticateWithBiometric,
        hasBiometricEnabled,
        validatePassword,
        generateSecurePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
