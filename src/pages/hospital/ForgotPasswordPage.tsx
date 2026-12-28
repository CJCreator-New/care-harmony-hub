import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { describeAuthError } from '@/lib/auth/authErrors';
import { AuthAside, AuthLayout, AuthLink } from '@/components/auth/AuthLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { AlertCircle } from 'lucide-react';

const emailSchema = z.object({
  email: z.string().email('Enter a valid email address'),
});

type EmailFormData = z.infer<typeof emailSchema>;

export default function ForgotPasswordPage() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [sentEmail, setSentEmail] = useState('');

  const form = useForm<EmailFormData>({
    resolver: zodResolver(emailSchema),
    defaultValues: {
      email: '',
    },
  });

  const onSubmit = async (data: EmailFormData) => {
    setIsSubmitting(true);
    setResetError(null);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(data.email, {
        redirectTo: `${window.location.origin}/hospital/reset-password`,
      });

      if (error) throw error;

      setSentEmail(data.email);
      setEmailSent(true);
    } catch (error) {
      console.error('Reset password error:', error);
      // Inline and persistent: it stays until the user edits the field or retries.
      setResetError(describeAuthError(error, 'password-reset'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title={emailSent ? 'Check your email' : 'Reset your password'}
      description={
        emailSent
          ? undefined
          : 'Enter the email address you sign in with. We send you a link to set a new password.'
      }
      topLink={<AuthLink to="/hospital/login">Back to sign-in</AuthLink>}
      aside={
        <AuthAside
          title="If you do not get the email"
          items={[
            { term: 'Wait a minute', detail: 'Then look in your spam folder.' },
            {
              term: 'Check the address',
              detail:
                'It has to be the one your account uses. Staff can ask their hospital administrator which address that is.',
            },
            {
              term: 'Use the newest link',
              detail: 'If you ask more than once, open the link in the latest email.',
            },
          ]}
        />
      }
    >
      {emailSent ? (
        <div className="space-y-6">
          <p className="text-sm" role="status">
            If <span className="break-words font-semibold">{sentEmail}</span> has an account, a link
            to set a new password is on its way.
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setEmailSent(false);
              form.reset();
            }}
          >
            Try another email
          </Button>
        </div>
      ) : (
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            onChange={() => resetError && setResetError(null)}
            className="space-y-5"
            noValidate
          >
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email address</FormLabel>
                  <FormControl>
                    <Input type="email" inputMode="email" autoComplete="email" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {resetError && (
              <Alert variant="destructive">
                <AlertCircle aria-hidden="true" />
                <AlertDescription>{resetError}</AlertDescription>
              </Alert>
            )}

            <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
              Send reset link
            </Button>
          </form>
        </Form>
      )}
    </AuthLayout>
  );
}
