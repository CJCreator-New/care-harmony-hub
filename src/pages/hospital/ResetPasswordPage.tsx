import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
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
import { SkeletonForm } from '@/components/ui/skeleton';
import { AuthLayout, AuthLink, PasswordInput } from '@/components/auth/AuthLayout';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';

const resetSchema = z
  .object({
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
      .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
      .regex(/[0-9]/, 'Password must contain at least one number')
      .regex(/[!@#$%^&*]/, 'Password must contain at least one symbol (!@#$%^&*)'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'The two passwords do not match',
    path: ['confirmPassword'],
  });

type ResetFormData = z.infer<typeof resetSchema>;

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState(false);
  const [isValidSession, setIsValidSession] = useState<boolean | null>(null);

  const form = useForm<ResetFormData>({
    resolver: zodResolver(resetSchema),
    defaultValues: {
      password: '',
      confirmPassword: '',
    },
  });

  const password = form.watch('password');

  useEffect(() => {
    // Check if we have a valid session from the reset link
    const checkSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      setIsValidSession(!!session);
    };
    checkSession();
  }, []);

  const onSubmit = async (data: ResetFormData) => {
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const { error } = await supabase.auth.updateUser({
        password: data.password,
      });

      if (error) throw error;

      setResetSuccess(true);

      toast({
        title: 'Password updated',
      });

      // Redirect after a short delay
      setTimeout(() => {
        navigate('/hospital/login');
      }, 3000);
    } catch (error) {
      console.error('Reset password error:', error);
      setSubmitError('Your password was not changed. Try again, or ask for a new link.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isValidSession === null) {
    return (
      <AuthLayout title="Checking your link">
        <SkeletonForm fields={2} />
      </AuthLayout>
    );
  }

  if (!isValidSession) {
    return (
      <AuthLayout
        title="This link no longer works"
        description="A reset link can be used once and only for a limited time. Ask for a new one and open it on this device."
        topLink={<AuthLink to="/hospital/login">Back to sign-in</AuthLink>}
      >
        <Button asChild size="lg">
          <Link to="/hospital/forgot-password">Request new link</Link>
        </Button>
      </AuthLayout>
    );
  }

  if (resetSuccess) {
    return (
      <AuthLayout title="Password updated" description="Taking you to the sign-in page.">
        <Button asChild size="lg">
          <Link to="/hospital/login">Go to sign-in</Link>
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Choose a new password"
      description="You use it from the next time you sign in."
      topLink={<AuthLink to="/hospital/login">Back to sign-in</AuthLink>}
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5" noValidate>
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel htmlFor="reset-password">New password</FormLabel>
                <FormControl aria-describedby="reset-password-rules">
                  <PasswordInput id="reset-password" autoComplete="new-password" {...field} />
                </FormControl>
                <FormMessage />
                <PasswordStrengthMeter id="reset-password-rules" password={password} />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="confirmPassword"
            render={({ field }) => (
              <FormItem>
                <FormLabel htmlFor="reset-confirm-password">Confirm new password</FormLabel>
                <FormControl>
                  <Input
                    id="reset-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {submitError && (
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          )}

          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            Save new password
          </Button>
        </form>
      </Form>
    </AuthLayout>
  );
}
