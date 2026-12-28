import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { useStaffInvitations } from '@/hooks/useStaffInvitations';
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
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { SkeletonForm } from '@/components/ui/skeleton';
import { AuthAside, AuthLayout, AuthLink, PasswordInput } from '@/components/auth/AuthLayout';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { UserRole } from '@/types/auth';
import { getRoleLabel } from '@/types/rbac';
import { getEdgeFunctionErrorMessage } from '@/lib/onboarding/edgeFunctionError';

const joinSchema = z
  .object({
    firstName: z.string().min(2, 'First name must be at least 2 characters'),
    lastName: z.string().min(2, 'Last name must be at least 2 characters'),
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

type JoinFormData = z.infer<typeof joinSchema>;

interface InvitationDetails {
  id: string;
  email: string;
  role: UserRole;
  hospital_id: string;
  hospital: {
    name: string;
  };
}

export default function JoinPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { getInvitationByToken } = useStaffInvitations();

  const [invitation, setInvitation] = useState<InvitationDetails | null>(null);
  const [isLoadingInvitation, setIsLoadingInvitation] = useState(true);
  const [invitationError, setInvitationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<JoinFormData>({
    resolver: zodResolver(joinSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      password: '',
      confirmPassword: '',
    },
  });

  const password = form.watch('password');

  useEffect(() => {
    if (token) {
      loadInvitation();
    }
  }, [token]);

  const loadInvitation = async () => {
    if (!token) {
      setInvitationError('Invalid invitation link');
      setIsLoadingInvitation(false);
      return;
    }

    const result = await getInvitationByToken(token);

    if (result.error || !result.data) {
      setInvitationError(result.error || 'Invalid or expired invitation');
    } else {
      setInvitation(result.data as InvitationDetails);
    }

    setIsLoadingInvitation(false);
  };

  const onSubmit = async (data: JoinFormData) => {
    if (!invitation || !token) return;

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const { data: result, error: invokeError } = await supabase.functions.invoke(
        'accept-invitation-signup',
        {
          body: {
            token,
            password: data.password,
            firstName: data.firstName,
            lastName: data.lastName,
          },
        }
      );

      if (invokeError) {
        // Show the server's reason (for example "Unable to accept invitation")
        // instead of supabase-js's generic non-2xx message.
        throw new Error(
          await getEdgeFunctionErrorMessage(invokeError, 'Failed to complete invitation')
        );
      }
      if (!result?.success) throw new Error(result?.error || 'Failed to complete invitation');

      if (result.session?.access_token && result.session?.refresh_token) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: result.session.access_token,
          refresh_token: result.session.refresh_token,
        });

        if (sessionError) {
          throw sessionError;
        }
      }

      const requiresLogin = Boolean(result.requires_login);

      toast({
        title: requiresLogin ? 'Account created' : `You joined ${invitation.hospital.name}`,
        description: requiresLogin ? 'Sign in to continue.' : undefined,
      });

      if (requiresLogin) {
        navigate('/hospital/login');
      } else {
        navigate('/dashboard');
      }
    } catch (error) {
      console.error('Join error:', error);
      const message = error instanceof Error ? error.message : 'Something went wrong';
      setSubmitError(message);
      toast({
        title: 'Registration failed',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingInvitation) {
    return (
      <AuthLayout title="Opening your invitation">
        <SkeletonForm fields={4} />
      </AuthLayout>
    );
  }

  if (invitationError || !invitation) {
    return (
      <AuthLayout
        title="Invalid Invitation"
        description={invitationError || 'This invitation link is invalid or has expired.'}
        topLink={<AuthLink to="/hospital/login">Sign in</AuthLink>}
      >
        <p className="text-sm">Ask your hospital administrator for a new join link.</p>
        <Button asChild variant="outline" className="mt-6">
          <Link to="/hospital">Go to home</Link>
        </Button>
      </AuthLayout>
    );
  }

  const roleLabel = getRoleLabel(invitation.role);

  return (
    <AuthLayout
      title={`Join ${invitation.hospital.name}`}
      description="Create your account. You can start as soon as it is ready."
      topLink={<AuthLink to="/hospital/login">Already registered? Sign in</AuthLink>}
      aside={
        <AuthAside
          title="Your invitation"
          items={[
            { term: 'Hospital', detail: invitation.hospital.name },
            {
              term: 'Role',
              detail: `${roleLabel}. If this is wrong, ask your administrator for a new link.`,
            },
            {
              term: 'Email',
              detail: <span className="break-words">{invitation.email}</span>,
            },
          ]}
        />
      }
    >
      <p className="mb-6 rounded-xl bg-muted px-4 py-3 text-sm lg:hidden">
        Role: <span className="font-medium">{roleLabel}</span>
        <br />
        Email: <span className="break-words font-medium">{invitation.email}</span>
      </p>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5" noValidate>
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
            <FormField
              control={form.control}
              name="firstName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>First Name</FormLabel>
                  <FormControl>
                    <Input autoComplete="given-name" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="lastName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Last Name</FormLabel>
                  <FormControl>
                    <Input autoComplete="family-name" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel htmlFor="join-password">Password</FormLabel>
                <FormControl aria-describedby="join-password-rules">
                  <PasswordInput id="join-password" autoComplete="new-password" {...field} />
                </FormControl>
                <FormMessage />
                <PasswordStrengthMeter id="join-password-rules" password={password} />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="confirmPassword"
            render={({ field }) => (
              <FormItem>
                <FormLabel htmlFor="join-confirm-password">Confirm Password</FormLabel>
                <FormControl>
                  <Input
                    id="join-confirm-password"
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
            Join team
          </Button>
        </form>
      </Form>
    </AuthLayout>
  );
}
