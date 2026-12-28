import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import {
  AuthAside,
  AuthField,
  AuthLayout,
  AuthLink,
  PasswordInput,
} from '@/components/auth/AuthLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { describeAuthError } from '@/lib/auth/authErrors';

/** PostgREST code for "no row": the account exists but has no patient role. */
const NO_ROWS = 'PGRST116';

export default function PatientLoginPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const emailInput = e.currentTarget.elements.namedItem('email') as HTMLInputElement;
    const passwordInput = e.currentTarget.elements.namedItem('password') as HTMLInputElement;
    const emailValid = emailInput.validity.valid;
    const passwordValid = passwordInput.validity.valid;
    setFieldErrors({
      email: emailValid ? undefined : 'Enter the email address you registered with',
      password: passwordValid ? undefined : 'Enter your password',
    });
    if (!emailValid || !passwordValid) {
      (emailValid ? passwordInput : emailInput).focus();
      return;
    }

    setIsLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        throw error;
      }

      if (data.user) {
        // Reset failed login attempts
        await supabase.rpc('reset_failed_login', {
          _user_id: data.user.id,
        });

        // Check if user is a patient
        const { data: roleData, error: roleError } = await supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', data.user.id)
          .eq('role', 'patient')
          .single();

        if (!roleData) {
          await supabase.auth.signOut();
          setFormError(
            roleError && roleError.code !== NO_ROWS
              ? 'We could not check your account, so you are not signed in. Try again.'
              : 'This sign-in is for patients only. Hospital staff sign in on the staff page.'
          );
          return;
        }

        toast({ title: 'Signed in' });

        navigate('/dashboard');
      }
    } catch (error) {
      console.error('Login error:', error);
      setFormError(describeAuthError(error, 'login'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in to the patient portal"
      description="For patients. Use the email address on your hospital record."
      topLink={<AuthLink to="/hospital/login">Hospital staff sign-in</AuthLink>}
      footer={
        <p>
          First time here? <AuthLink to="/patient-register">Register for the portal</AuthLink>
        </p>
      }
      aside={
        <AuthAside
          title="What you can do here"
          items={[
            {
              term: 'Appointments',
              detail: 'See your visits and ask the hospital for a new one.',
            },
            {
              term: 'Results and prescriptions',
              detail: 'Read your lab results, prescriptions and medical history.',
            },
            { term: 'Messages', detail: 'Write to your care team and read their replies.' },
          ]}
        />
      }
    >
      <form onSubmit={handleLogin} className="space-y-5" noValidate>
        <AuthField id="email" label="Email address" error={fieldErrors.email}>
          <Input
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </AuthField>

        <div className="space-y-1.5">
          <AuthField id="password" label="Password" error={fieldErrors.password}>
            <PasswordInput
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </AuthField>
          <p className="text-right text-sm">
            <AuthLink to="/patient/forgot-password">Forgot password?</AuthLink>
          </p>
        </div>

        {formError && (
          <Alert variant="destructive" aria-live="assertive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}

        <Button type="submit" size="lg" className="w-full" loading={isLoading}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  );
}
