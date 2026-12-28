import { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLog } from '@/hooks/useActivityLog';
import { AuthAside, AuthLayout, AuthLink, PasswordInput } from '@/components/auth/AuthLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { toast } from 'sonner';
import { AlertCircle, Info } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { MFA_REENROLL_LOGIN_STATE } from '@/lib/auth/mfa';
import { clearDevTestRole } from '@/utils/devRoleSwitch';
import { describeAuthError } from '@/lib/auth/authErrors';
import { consumeSignOutReason } from '@/lib/hooks/auth/useSessionTimeout';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginFormData = z.infer<typeof loginSchema>;

const MOCK_ACCOUNTS = [
  { role: 'Admin', email: 'admin@testgeneral.com' },
  { role: 'Doctor', email: 'doctor@testgeneral.com' },
  { role: 'Nurse', email: 'nurse@testgeneral.com' },
  { role: 'Receptionist', email: 'reception@testgeneral.com' },
  { role: 'Pharmacist', email: 'pharmacy@testgeneral.com' },
  { role: 'Lab technician', email: 'lab@testgeneral.com' },
  { role: 'Patient', email: 'patient@testgeneral.com' },
];

export default function LoginPage() {
  const [signedOutForInactivity, setSignedOutForInactivity] = useState(false);
  const location = useLocation();
  const mustReenrollMfa =
    (location.state as { mfaReenroll?: boolean } | null)?.mfaReenroll ===
    MFA_REENROLL_LOGIN_STATE.mfaReenroll;

  const { login } = useAuth();
  const isE2EMockAuthEnabled = import.meta.env.VITE_E2E_MOCK_AUTH === 'true';
  const { logActivity } = useActivityLog();
  const navigate = useNavigate();

  const form = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const isLoading = form.formState.isSubmitting;

  useEffect(() => {
    if (consumeSignOutReason() === 'inactivity') setSignedOutForInactivity(true);
  }, []);

  useEffect(() => {
    const hadDevOverride =
      import.meta.env.DEV &&
      typeof window !== 'undefined' &&
      !!window.localStorage.getItem('testRole');
    clearDevTestRole();
    if (typeof window !== 'undefined') window.localStorage.removeItem('preferredRole');
    if (hadDevOverride) {
      toast.info('Dev role override cleared. Login uses authenticated roles only.');
    }
  }, []);

  const onSubmit = async (data: LoginFormData) => {
    try {
      const { error } = await login(data.email, data.password);

      if (error) {
        // Inline message only (role="alert" below). The toast title is kept for the e2e page object.
        form.setError('root', { message: describeAuthError(error, 'login') });
        toast.error('Login Failed');
        return;
      }

      if (isE2EMockAuthEnabled) {
        logActivity({ actionType: 'login', details: { email: data.email } });
        clearDevTestRole();
        toast.success('Signed in');
        navigate('/dashboard');
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user ?? null;

      if (!user) {
        // Auth succeeded but session couldn't be read — sign out cleanly and ask user to retry
        await supabase.auth.signOut();
        form.setError('root', { message: 'We could not start your session. Try again.' });
        toast.error('Login Failed');
        return;
      }

      // The second factor is enforced by the route guard (ProtectedRoute): a
      // user with a verified Supabase MFA factor is held on the challenge page
      // until the session is aal2, and admin/doctor without one are sent to
      // enrol. Nothing here decides whether 2FA applies.
      logActivity({ actionType: 'login', details: { email: data.email } });
      clearDevTestRole();
      toast.success('Signed in');
      navigate('/dashboard');
    } catch (err) {
      console.error('Login error:', err);
      form.setError('root', { message: describeAuthError(err, 'login') });
      toast.error('Login Failed');
    }
  };

  return (
    <AuthLayout
      title="Sign in to your hospital"
      description="For hospital staff."
      topLink={<AuthLink to="/patient-login">Patient sign-in</AuthLink>}
      footer={
        <p>
          New to CareHarmony? <AuthLink to="/hospital/signup">Register your hospital</AuthLink>
        </p>
      }
      aside={
        <AuthAside
          title="Before you sign in"
          items={[
            {
              term: 'Doctors and administrators',
              detail:
                'Keep your phone with you. After the password you enter a 6-digit code from an authenticator app. The first time, you set the app up here.',
            },
            {
              term: 'Shared computers',
              detail: 'You are signed out after 30 minutes without activity.',
            },
            {
              term: 'New staff',
              detail:
                'Open the join link from your hospital administrator. It creates your account with the right role.',
            },
          ]}
        />
      }
    >
      <Helmet>
        <title>Hospital Login | CareHarmony HIMS</title>
        <meta
          name="description"
          content="Sign in to your CareHarmony HIMS hospital account to manage patients, appointments, prescriptions, and clinical workflows."
        />
        <link rel="canonical" href="/hospital/login" />
        <meta property="og:title" content="Hospital Login | CareHarmony HIMS" />
        <meta
          property="og:description"
          content="Sign in to your CareHarmony HIMS hospital account."
        />
        <meta property="og:url" content="/hospital/login" />
      </Helmet>

      {mustReenrollMfa && (
        <Alert role="status" variant="info" className="mb-6">
          <Info aria-hidden="true" />
          <AlertDescription>
            Your backup code was accepted and your old authenticator was removed. Sign in again to
            set up a new one.
          </AlertDescription>
        </Alert>
      )}

      {signedOutForInactivity && (
        <Alert role="status" variant="info" className="mb-6">
          <Info aria-hidden="true" />
          <AlertDescription>
            You were signed out after 30 minutes without activity. Sign in again to continue.
          </AlertDescription>
        </Alert>
      )}

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5" noValidate>
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel htmlFor="email">Email address</FormLabel>
                <FormControl>
                  <Input
                    id="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    aria-required="true"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel htmlFor="password">Password</FormLabel>
                <FormControl>
                  <PasswordInput
                    id="password"
                    autoComplete="current-password"
                    aria-required="true"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
                <p className="text-right text-sm">
                  <AuthLink to="/hospital/forgot-password">Forgot password?</AuthLink>
                </p>
              </FormItem>
            )}
          />

          {form.formState.errors.root && (
            <Alert variant="destructive" role="alert" aria-live="assertive">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{form.formState.errors.root.message}</AlertDescription>
            </Alert>
          )}

          <Button type="submit" size="lg" className="w-full" loading={isLoading}>
            Sign in
          </Button>
        </form>
      </Form>

      {/* Only when VITE_E2E_MOCK_AUTH=true */}
      {isE2EMockAuthEnabled && (
        <section
          aria-labelledby="mock-accounts"
          className="mt-6 rounded-xl bg-muted p-4 text-xs text-muted-foreground"
        >
          <h2 id="mock-accounts" className="text-xs font-semibold text-foreground">
            Test accounts (mock sign-in is on)
          </h2>
          <p className="mt-1">
            Password: the <code>VITE_E2E_MOCK_PASSWORD</code> value from <code>.env.test</code>.
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {MOCK_ACCOUNTS.map(({ role, email }) => (
              <li key={role}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  title={email}
                  onClick={() => {
                    form.setValue('email', email);
                    form.setValue(
                      'password',
                      import.meta.env.DEV ? (import.meta.env.VITE_E2E_MOCK_PASSWORD ?? '') : ''
                    );
                  }}
                >
                  {role}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </AuthLayout>
  );
}
