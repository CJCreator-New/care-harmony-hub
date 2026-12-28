import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Stepper } from '@/components/ui/stepper';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Check, UserPlus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getRoleLabel } from '@/types/rbac';

type Role = 'admin' | 'doctor' | 'nurse' | 'receptionist' | 'pharmacist' | 'lab_technician';

const roleDetails: Record<Role, { label: string; description: string; permissions: string[] }> = {
  admin: {
    label: getRoleLabel('admin'),
    description: 'Full system access and management',
    permissions: ['Manage staff', 'System settings', 'View all reports', 'Full data access'],
  },
  doctor: {
    label: getRoleLabel('doctor'),
    description: 'Clinical care and patient management',
    permissions: ['View patients', 'Consultations', 'Prescriptions', 'Lab orders'],
  },
  nurse: {
    label: getRoleLabel('nurse'),
    description: 'Patient care and clinical support',
    permissions: ['View patients', 'Record vitals', 'Triage', 'Assist consultations'],
  },
  receptionist: {
    label: getRoleLabel('receptionist'),
    description: 'Front desk operations',
    permissions: ['Patient registration', 'Appointments', 'Check-in', 'Billing'],
  },
  pharmacist: {
    label: getRoleLabel('pharmacist'),
    description: 'Medication dispensing and management',
    permissions: ['View prescriptions', 'Dispense medications', 'Inventory', 'Drug interactions'],
  },
  lab_technician: {
    label: getRoleLabel('lab_technician'),
    description: 'Laboratory operations',
    permissions: ['Process lab orders', 'Enter results', 'Sample collection', 'QC'],
  },
};

const STEPS = [
  { id: 'person', label: 'Person' },
  { id: 'role', label: 'Role' },
  { id: 'review', label: 'Review' },
];

interface StaffOnboardingWizardProps {
  onComplete?: () => void;
}

export function StaffOnboardingWizard({ onComplete }: StaffOnboardingWizardProps) {
  const { hospital, profile } = useAuth();
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    roles: [] as Role[],
    customMessage: '',
  });

  const toggleRole = (role: Role) => {
    setFormData((prev) => ({
      ...prev,
      roles: prev.roles.includes(role)
        ? prev.roles.filter((r) => r !== role)
        : [...prev.roles, role],
    }));
  };

  const validateStep = (stepNum: number): boolean => {
    switch (stepNum) {
      case 1:
        if (!formData.firstName || !formData.lastName || !formData.email) {
          toast({
            title: 'Missing fields',
            description: 'Enter the first name, last name and email address.',
            variant: 'destructive',
          });
          return false;
        }
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(formData.email)) {
          toast({
            title: 'Invalid email',
            description: 'Enter a valid email address.',
            variant: 'destructive',
          });
          return false;
        }
        return true;
      case 2:
        if (formData.roles.length === 0) {
          toast({
            title: 'No role selected',
            description: 'Choose a role.',
            variant: 'destructive',
          });
          return false;
        }
        if (formData.roles.length > 1) {
          // Only one invitation per email can be pending, and the wizard cannot
          // carry several roles. Refuse here rather than silently dropping roles.
          toast({
            title: 'One role per invitation',
            description:
              'Select a single role. Send a separate invitation for each additional role.',
            variant: 'destructive',
          });
          return false;
        }
        return true;
      default:
        return true;
    }
  };

  const nextStep = () => {
    if (validateStep(step)) {
      setStep((prev) => Math.min(prev + 1, 3));
    }
  };

  const prevStep = () => {
    setStep((prev) => Math.max(prev - 1, 1));
  };

  const handleSubmit = async () => {
    if (!hospital?.id) return;

    setIsLoading(true);
    try {
      // invited_by references profiles.id (not the auth user id).
      if (!profile?.id)
        throw new Error('Your profile is not ready yet. Reload the page and try again.');
      if (formData.roles.length !== 1) throw new Error('Select exactly one role per invitation.');

      // A single invitation: a second pending row for the same email would violate
      // UNIQUE(hospital_id, email, status) on staff_invitations.
      const invitations = formData.roles.map((role) => ({
        hospital_id: hospital.id,
        email: formData.email.toLowerCase(),
        role: role,
        invited_by: profile.id,
        token: crypto.randomUUID(),
        status: 'pending' as const,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      }));

      const { error } = await supabase.from('staff_invitations').insert(invitations as any);

      if (error) {
        if (error.code === '23505') {
          throw new Error('An active invitation for this email already exists.');
        }
        throw error;
      }

      toast({
        title: 'Invitation created',
        description: `Invitation created for ${formData.email}. No email is sent yet.`,
      });

      // Reset and close
      setFormData({
        firstName: '',
        lastName: '',
        email: '',
        roles: [],
        customMessage: '',
      });
      setStep(1);
      setIsOpen(false);
      onComplete?.();
    } catch (error: any) {
      toast({
        title: 'Could not create the invitation',
        description: error.message || 'Failed to send invitation',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const allPermissions = formData.roles.flatMap((role) => roleDetails[role].permissions);
  const uniquePermissions = [...new Set(allPermissions)];

  const personName = `${formData.firstName} ${formData.lastName}`;

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus aria-hidden="true" />
          Invite staff member
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Invite staff member</DialogTitle>
          <DialogDescription>
            No email is sent yet. You will share a join link with this person from Staff Management.
          </DialogDescription>
        </DialogHeader>

        <Stepper label="Invitation steps" steps={STEPS} current={step - 1} />

        {step === 1 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="firstName">First name (required)</Label>
              <Input
                id="firstName"
                autoComplete="off"
                value={formData.firstName}
                onChange={(e) => setFormData((p) => ({ ...p, firstName: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Last name (required)</Label>
              <Input
                id="lastName"
                autoComplete="off"
                value={formData.lastName}
                onChange={(e) => setFormData((p) => ({ ...p, lastName: e.target.value }))}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="email">Email address (required)</Label>
              <Input
                id="email"
                type="email"
                autoComplete="off"
                value={formData.email}
                onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-medium">
              Role for {personName}. One role per invitation.
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.entries(roleDetails) as [Role, (typeof roleDetails)[Role]][]).map(
                ([role, details]) => {
                  const isSelected = formData.roles.includes(role);
                  return (
                    <button
                      key={role}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleRole(role)}
                      className={cn(
                        'flex items-start justify-between gap-3 rounded-lg border p-3 text-left transition-colors duration-press hover:bg-muted',
                        isSelected && 'border-primary bg-primary-subtle'
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{details.label}</span>
                        <span className="block text-sm text-muted-foreground">
                          {details.description}
                        </span>
                      </span>
                      {isSelected && (
                        <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                      )}
                    </button>
                  );
                }
              )}
            </div>
          </fieldset>
        )}

        {step === 3 && (
          <dl className="divide-y rounded-lg border text-sm">
            {[
              ['Name', personName],
              ['Email', formData.email],
              ['Role', formData.roles.map((role) => roleDetails[role].label).join(', ')],
              ['Will be able to', uniquePermissions.join(', ')],
            ].map(([label, value]) => (
              <div key={label} className="px-4 py-2.5 sm:grid sm:grid-cols-[8rem,1fr] sm:gap-4">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="min-w-0 break-words font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        <DialogFooter>
          {step > 1 && (
            <Button variant="outline" onClick={prevStep}>
              Back
            </Button>
          )}
          {step < 3 ? (
            <Button onClick={nextStep} disabled={step === 2 && formData.roles.length === 0}>
              Next
            </Button>
          ) : (
            <Button onClick={handleSubmit} loading={isLoading}>
              Create invitation
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
