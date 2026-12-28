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
import { useStaffInvitations } from '@/hooks/useStaffInvitations';
import { useActivityLog } from '@/hooks/useActivityLog';
import { useToast } from '@/hooks/use-toast';
import { UserRole } from '@/types/auth';
import { getRoleLabel } from '@/types/rbac';
import { Copy, Check, ExternalLink } from 'lucide-react';

const inviteSchema = z.object({
  email: z.string().email('Enter an email address, for example name@hospital.org'),
  role: z.enum(['doctor', 'nurse', 'receptionist', 'pharmacist', 'lab_technician'] as const),
});

type InviteFormData = z.infer<typeof inviteSchema>;

interface StaffInviteModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const roleDescriptions: Record<string, string> = {
  doctor: 'Can manage consultations, prescriptions, and patient care',
  nurse: 'Can record vitals, assist consultations, and manage queue',
  receptionist: 'Can manage appointments, check-ins, and billing',
  pharmacist: 'Can dispense medications and manage inventory',
  lab_technician: 'Can process lab orders and upload results',
};

export function StaffInviteModal({ open, onOpenChange, onSuccess }: StaffInviteModalProps) {
  const { createInvitation, isLoading } = useStaffInvitations();
  const { logActivity } = useActivityLog();
  const { toast } = useToast();
  const [selectedRole, setSelectedRole] = useState<string>('');
  const [inviteSuccess, setInviteSuccess] = useState<{ email: string; token: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const form = useForm<InviteFormData>({
    resolver: zodResolver(inviteSchema),
    defaultValues: {
      email: '',
      role: undefined,
    },
  });

  const getJoinLink = (token: string) => `${window.location.origin}/hospital/join/${token}`;

  const copyToClipboard = async (token: string) => {
    try {
      await navigator.clipboard.writeText(getJoinLink(token));
      setCopied(true);
      toast({ title: 'Link copied', description: 'Share it with the person you invited.' });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        title: 'Could not copy the link',
        description: 'Select the link and copy it.',
        variant: 'destructive',
      });
    }
  };

  const onSubmit = async (data: InviteFormData) => {
    const result = await createInvitation({
      email: data.email,
      role: data.role as UserRole,
    });

    if (result.error) {
      toast({
        title: 'Could not create the invitation',
        description: result.error,
        variant: 'destructive',
      });
      return;
    }

    // Log activity
    logActivity({
      actionType: 'staff_invite',
      entityType: 'staff_invitation',
      entityId: result.data?.id,
      details: { email: data.email, role: data.role },
    });

    setInviteSuccess({ email: data.email, token: result.data?.token || '' });
    onSuccess?.();
  };

  const handleClose = () => {
    form.reset();
    setSelectedRole('');
    setInviteSuccess(null);
    setCopied(false);
    onOpenChange(false);
  };

  const handleInviteAnother = () => {
    form.reset();
    setSelectedRole('');
    setInviteSuccess(null);
    setCopied(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        {inviteSuccess ? (
          <>
            <DialogHeader>
              <DialogTitle>Invitation Created</DialogTitle>
              <DialogDescription className="[overflow-wrap:anywhere]">
                No email is sent yet. Share this link with <strong>{inviteSuccess.email}</strong> to
                join your hospital.
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-center gap-2">
              <Input
                readOnly
                aria-label="Join link"
                value={getJoinLink(inviteSuccess.token)}
                onFocus={(event) => event.target.select()}
                className="identifier"
              />
              <Button
                variant="outline"
                onClick={() => copyToClipboard(inviteSuccess.token)}
                className="shrink-0"
              >
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? 'Copied' : 'Copy link'}
              </Button>
            </div>
            <Button
              variant="link"
              className="w-fit px-0"
              onClick={() => window.open(getJoinLink(inviteSuccess.token), '_blank')}
            >
              <ExternalLink aria-hidden="true" />
              Open the join page
            </Button>

            <DialogFooter>
              <Button variant="outline" onClick={handleInviteAnother}>
                Invite another
              </Button>
              <Button onClick={handleClose}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Invite staff member</DialogTitle>
              <DialogDescription>
                You get a join link to share. The person sets their own password.
              </DialogDescription>
            </DialogHeader>

            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email address</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="email"
                          autoComplete="off"
                          placeholder="staff@example.com"
                        />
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
                      <Select
                        onValueChange={(value) => {
                          field.onChange(value);
                          setSelectedRole(value);
                        }}
                        defaultValue={field.value}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Choose a role" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="doctor">{getRoleLabel('doctor')}</SelectItem>
                          <SelectItem value="nurse">{getRoleLabel('nurse')}</SelectItem>
                          <SelectItem value="receptionist">
                            {getRoleLabel('receptionist')}
                          </SelectItem>
                          <SelectItem value="pharmacist">{getRoleLabel('pharmacist')}</SelectItem>
                          <SelectItem value="lab_technician">
                            {getRoleLabel('lab_technician')}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      {selectedRole && (
                        <FormDescription>{roleDescriptions[selectedRole]}</FormDescription>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <DialogFooter>
                  <Button type="button" variant="outline" onClick={handleClose}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={isLoading}>
                    Send invitation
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
