import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import {
  AuthAside,
  AuthField,
  AuthLayout,
  RegistrationStepper,
} from '@/components/auth/AuthLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { SkeletonList } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AlertCircle, Users, X } from 'lucide-react';
import { UserRole } from '@/types/auth';
import { getRoleLabel } from '@/types/rbac';
import { useStaffInvitations } from '@/hooks/useStaffInvitations';

interface PendingStaff {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
}

const roleOptions: { role: UserRole; description: string }[] = [
  { role: 'admin', description: 'Staff, hospital settings, reports and the audit log' },
  { role: 'doctor', description: 'Consultations, lab results and prescriptions' },
  { role: 'nurse', description: 'Triage, vitals and medication administration' },
  { role: 'receptionist', description: 'Appointments, check-in, the queue and invoices' },
  { role: 'pharmacist', description: 'Prescription checks, dispensing and stock' },
  { role: 'lab_technician', description: 'Lab orders, results and critical values' },
];

export default function AdminRoleSetupPage() {
  const navigate = useNavigate();
  const { user, hospital, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const { createInvitation } = useStaffInvitations();

  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [pendingStaff, setPendingStaff] = useState<PendingStaff[]>([]);
  const [isSendingInvites, setIsSendingInvites] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Form state for adding staff
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffFirstName, setNewStaffFirstName] = useState('');
  const [newStaffLastName, setNewStaffLastName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<UserRole>('doctor');

  useEffect(() => {
    // Redirect if not authenticated or no hospital
    if (!authLoading && (!user || !hospital)) {
      navigate('/hospital/login');
    }
  }, [user, hospital, authLoading, navigate]);

  const handleAddStaff = () => {
    const found: Record<string, string> = {};
    if (!newStaffFirstName.trim()) found.firstName = 'Enter the first name';
    if (!newStaffLastName.trim()) found.lastName = 'Enter the last name';

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!newStaffEmail.trim()) found.email = 'Enter the email address';
    else if (!emailRegex.test(newStaffEmail)) found.email = 'Enter a valid email address';
    else if (pendingStaff.some((s) => s.email.toLowerCase() === newStaffEmail.toLowerCase()))
      found.email = 'This email is already in the list';

    setErrors(found);
    const firstId = Object.keys(found)[0];
    if (firstId) {
      document.getElementById(firstId)?.focus();
      return;
    }

    const newStaff: PendingStaff = {
      id: crypto.randomUUID(),
      email: newStaffEmail.trim(),
      firstName: newStaffFirstName.trim(),
      lastName: newStaffLastName.trim(),
      role: newStaffRole,
    };

    setPendingStaff([...pendingStaff, newStaff]);
    setNewStaffEmail('');
    setNewStaffFirstName('');
    setNewStaffLastName('');
    setNewStaffRole('doctor');
    setIsAddDialogOpen(false);
  };

  const handleRemoveStaff = (id: string) => {
    setPendingStaff(pendingStaff.filter((s) => s.id !== id));
  };

  const handleSendInvitations = async () => {
    if (pendingStaff.length === 0) {
      navigate('/hospital/profile-setup');
      return;
    }

    setIsSendingInvites(true);
    setSubmitError(null);

    try {
      for (const staff of pendingStaff) {
        const result = await createInvitation({
          email: staff.email,
          role: staff.role,
        });
        if (result.error) {
          throw new Error(result.error);
        }
      }

      toast({
        title: `${pendingStaff.length} ${pendingStaff.length === 1 ? 'invitation' : 'invitations'} created`,
        description: 'No email is sent. Share each join link from Staff Management.',
      });

      navigate('/hospital/profile-setup');
    } catch (error) {
      console.error('Error sending invitations:', error);
      setSubmitError(error instanceof Error ? error.message : 'Failed to create invitations');
    } finally {
      setIsSendingInvites(false);
    }
  };

  const handleSkip = () => {
    toast({
      title: 'Staff setup skipped',
      description: 'You can add staff later from Staff Management.',
    });
    navigate('/hospital/profile-setup');
  };

  if (authLoading) {
    return (
      <AuthLayout title="Add your staff" progress={<RegistrationStepper current={2} />}>
        <SkeletonList items={3} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Add your staff"
      description={`Name the people who will use CareHarmony at ${hospital?.name || 'your hospital'}. You can skip this and add them later.`}
      progress={<RegistrationStepper current={2} />}
      aside={
        <AuthAside
          title="What each role opens"
          items={roleOptions.map(({ role, description }) => ({
            term: getRoleLabel(role),
            detail: description,
          }))}
        />
      }
    >
      <section aria-labelledby="staff-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="staff-heading" className="text-base font-semibold">
            Staff to invite
            {pendingStaff.length > 0 && (
              <span className="ml-2 font-normal tabular-nums text-muted-foreground">
                {pendingStaff.length}
              </span>
            )}
          </h2>
          <Button
            variant="outline"
            onClick={() => {
              setErrors({});
              setIsAddDialogOpen(true);
            }}
          >
            Add staff
          </Button>
        </div>

        <ul className="surface mt-3 divide-y">
          <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
            <span className="min-w-0 flex-1 basis-40">
              <span className="block text-sm font-medium">You</span>
              <span className="block break-words text-sm text-muted-foreground">{user?.email}</span>
            </span>
            <Badge variant="outline">{getRoleLabel('admin')}</Badge>
          </li>
          {pendingStaff.map((staff) => {
            const name = `${staff.firstName} ${staff.lastName}`;
            return (
              <li key={staff.id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block break-words text-sm font-medium">{name}</span>
                    <span className="block break-words text-sm text-muted-foreground">
                      {staff.email}
                    </span>
                  </span>
                  <Badge variant="outline">{getRoleLabel(staff.role)}</Badge>
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${name}`}
                  onClick={() => handleRemoveStaff(staff.id)}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
        {pendingStaff.length === 0 && (
          <EmptyState
            icon={Users}
            size="sm"
            title="No one else yet"
            description="Add the people who start with you. Each gets their own join link."
          />
        )}
      </section>

      {submitError && (
        <Alert variant="destructive" className="mt-6">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{submitError}</AlertDescription>
        </Alert>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <Button variant="outline" size="lg" onClick={handleSkip} disabled={isSendingInvites}>
          Skip for now
        </Button>
        <Button
          size="lg"
          className="flex-1"
          onClick={handleSendInvitations}
          loading={isSendingInvites}
        >
          {pendingStaff.length === 0 ? 'Continue' : 'Create invitations and continue'}
        </Button>
      </div>

      <p className="mt-4 text-sm text-muted-foreground">
        No email is sent yet. Share each invitation's join link from Staff Management so staff can
        create their account.
      </p>

      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add staff member</DialogTitle>
            <DialogDescription>
              The email address must be the one they will sign in with.
            </DialogDescription>
          </DialogHeader>

          <form
            id="add-staff"
            noValidate
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              handleAddStaff();
            }}
          >
            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              <AuthField id="firstName" label="First name" error={errors.firstName}>
                <Input
                  autoComplete="off"
                  value={newStaffFirstName}
                  onChange={(e) => setNewStaffFirstName(e.target.value)}
                />
              </AuthField>
              <AuthField id="lastName" label="Last name" error={errors.lastName}>
                <Input
                  autoComplete="off"
                  value={newStaffLastName}
                  onChange={(e) => setNewStaffLastName(e.target.value)}
                />
              </AuthField>
            </div>

            <AuthField id="email" label="Email address" error={errors.email}>
              <Input
                type="email"
                inputMode="email"
                autoComplete="off"
                value={newStaffEmail}
                onChange={(e) => setNewStaffEmail(e.target.value)}
              />
            </AuthField>

            <Select
              value={newStaffRole}
              onValueChange={(value) => setNewStaffRole(value as UserRole)}
            >
              <AuthField
                id="staffRole"
                label="Role"
                hint={roleOptions.find((r) => r.role === newStaffRole)?.description}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
              </AuthField>
              <SelectContent>
                {roleOptions.map(({ role }) => (
                  <SelectItem key={role} value={role}>
                    {getRoleLabel(role)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </form>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-staff">
              Add to list
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AuthLayout>
  );
}
