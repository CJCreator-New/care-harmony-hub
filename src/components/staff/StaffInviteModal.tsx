import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useStaffInvitations } from '@/hooks/useStaffInvitations';
import { getRoleLabel } from '@/types/rbac';
import { recordActivity } from '@/utils/auditLogQueue';
import { JoinLink } from './JoinLink';
import { changeStaffRoles, findPersonByEmail, StaffChangeError } from './staffRoles';

/** An Admin is made from the staff list, once the person has joined. */
const INVITED_ROLES = ['doctor', 'nurse', 'receptionist', 'pharmacist', 'lab_technician'] as const;

const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter an email address, for example name@hospital.org'),
  role: z.enum(INVITED_ROLES, { message: 'Choose a role' }),
});
type Invite = z.infer<typeof inviteSchema>;

const roleDescriptions: Record<Invite['role'], string> = {
  doctor: 'Consultations, prescriptions, lab orders',
  nurse: 'Vitals, preparing patients, ward care',
  receptionist: 'Check-in, appointments, billing',
  pharmacist: 'Dispensing and medicine stock',
  lab_technician: 'Lab tests and results',
};

type Done =
  | { kind: 'link'; email: string; token: string; expiresAt: string }
  | { kind: 'access'; name: string; role: Invite['role'] };

interface StaffInviteModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function StaffInviteModal({ open, onOpenChange, onSuccess }: StaffInviteModalProps) {
  const { user, profile } = useAuth();
  const { createInvitation } = useStaffInvitations();
  const [done, setDone] = useState<Done | null>(null);
  const form = useForm<Invite>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: '', role: undefined },
  });
  const chosenRole = form.watch('role');
  const refuse = (message: string) => form.setError('root', { message });

  const reset = () => {
    form.reset();
    setDone(null);
  };
  const close = () => {
    reset();
    onOpenChange(false);
  };

  const onSubmit = async ({ email, role }: Invite) => {
    if (!user?.id || !profile?.hospital_id) return;
    const hospitalId = profile.hospital_id;

    try {
      // A join link makes a new account, so it cannot work for someone who already has one.
      const known = await findPersonByEmail(hospitalId, email);
      if (known && known.roles.length > 0) {
        const roles = known.roles.map(getRoleLabel).join(', ');
        form.setError('email', {
          message: `${known.name} already works here (${roles}). Change their roles in the staff list.`,
        });
        return;
      }
      if (known) {
        await changeStaffRoles({
          hospitalId,
          actorId: user.id,
          userId: known.user_id,
          wanted: [role],
          action: 'staff_access_restored',
        });
        setDone({ kind: 'access', name: known.name, role });
        onSuccess?.();
        return;
      }
    } catch (error) {
      refuse(
        error instanceof StaffChangeError
          ? error.message
          : 'We could not check this email address. Nothing was saved. Try again.'
      );
      return;
    }

    const result = await createInvitation({ email, role });
    if (result.error || !result.data?.token) {
      refuse(result.error || 'The invitation was not saved. Try again.');
      return;
    }
    void recordActivity({
      user_id: user.id,
      hospital_id: hospitalId,
      action_type: 'staff_invite',
      entity_type: 'staff_invitation',
      entity_id: result.data.id,
      details: { email, role },
    });
    setDone({
      kind: 'link',
      email,
      token: result.data.token,
      expiresAt: result.data.expires_at,
    });
    onSuccess?.();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="sm:max-w-md">
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {done.kind === 'link' ? 'Join link ready' : `${done.name} has access again`}
              </DialogTitle>
              <DialogDescription className="[overflow-wrap:anywhere]">
                {done.kind === 'link'
                  ? `No email is sent. Give this link to ${done.email} yourself, for example in a message.`
                  : `They already had an account here, so no link is needed. They sign in as ${getRoleLabel(done.role)} with their old password.`}
              </DialogDescription>
            </DialogHeader>
            {done.kind === 'link' && <JoinLink token={done.token} expiresAt={done.expiresAt} />}
            <DialogFooter>
              <Button variant="outline" onClick={reset}>
                Invite another
              </Button>
              <Button variant={done.kind === 'link' ? 'outline' : 'default'} onClick={close}>
                Done
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Invite staff</DialogTitle>
              <DialogDescription>
                You get a link to pass on. The person opens it and sets their own password.
              </DialogDescription>
            </DialogHeader>

            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email address</FormLabel>
                      <FormControl>
                        <Input {...field} type="email" autoComplete="off" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="role"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Role</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value ?? ''}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Choose a role" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {INVITED_ROLES.map((role) => (
                            <SelectItem key={role} value={role}>
                              {getRoleLabel(role)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {chosenRole && (
                        <FormDescription>{roleDescriptions[chosenRole]}</FormDescription>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {form.formState.errors.root && (
                  <p role="alert" className="text-sm text-destructive">
                    {form.formState.errors.root.message}
                  </p>
                )}

                <DialogFooter>
                  <Button type="button" variant="outline" onClick={close}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={form.formState.isSubmitting}>
                    Create join link
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
